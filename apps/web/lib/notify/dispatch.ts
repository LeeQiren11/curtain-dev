import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { appBaseUrl } from "@/lib/env.server";
import type { Tables } from "@/lib/supabase/database.types";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/config";
import { isPlaceholderEmail } from "@/lib/auth/social/pure";
import { sendEmail } from "./email";
import { paymentEmail } from "./templates/payment";
import type { PaymentTransition } from "./payment-transition";

type Payment = Pick<Tables<"payments">, "id" | "submitted_at" | "reviewed_at" | "amount_local" | "currency" | "reference_code" | "reject_reason" | "actual_amount">;
type Order = Pick<Tables<"orders">, "id" | "order_no" | "customer_id" | "country_code">;

function format(amount: number, currency: string) {
  return `${amount.toFixed(currency === "VND" || currency === "IDR" ? 0 : 2)} ${currency}`;
}

export async function dispatchPaymentNotification(payment: Payment, order: Order, event: PaymentTransition) {
  const admin = createAdminClient();
  const { data: customer, error: customerError } = await admin.from("profiles")
    .select("id, locale, is_active").eq("id", order.customer_id).eq("role", "customer").maybeSingle();
  if (customerError) throw customerError;
  const customerLocale = isLocale(customer?.locale) ? customer.locale : DEFAULT_LOCALE;
  const recipients = new Map<string, string>();
  if (event === "payment_submitted") {
    const { data, error } = await admin.from("profiles").select("id, locale").eq("role", "finance").eq("is_active", true);
    if (error) throw error;
    for (const profile of data) recipients.set(profile.id, profile.locale ?? DEFAULT_LOCALE);
  } else {
    if (customer?.is_active) recipients.set(customer.id, customerLocale);
    if (event === "payment_approved") {
      const { data, error } = await admin.from("profiles").select("id")
        .in("role", ["cs", "cs_lead"]).eq("is_active", true).contains("agent_countries", [order.country_code]);
      if (error) throw error;
      for (const profile of data) recipients.set(profile.id, customerLocale);
    }
  }

  const revision = event === "payment_submitted" ? payment.submitted_at : payment.reviewed_at;
  if (!revision || !Number.isFinite(Date.parse(revision))) throw new Error("notification_revision_missing");
  const deliveryRevision = new Date(revision).toISOString();
  let delivered = 0;
  // 邮件仅链接需登录的页面，不携带私有凭证链接或账号数据。
  for (const [id, language] of recipients) {
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (error) throw error;
    // 微信/Zalo/WhatsApp 注册的账号用内部占位邮箱，不发信（0020）
    if (!data.user.email || !data.user.email_confirmed_at || isPlaceholderEmail(data.user.email)) continue;
    const locale = isLocale(language) ? language : DEFAULT_LOCALE;
    const finance = event === "payment_submitted";
    const path = finance ? `/${locale}/finance/payments` : `/${locale}/orders/${order.id}`;
    // 客服不会收到客户专用的订单链接。
    const link = finance || id === order.customer_id ? `\n\n${appBaseUrl()}${path}` : "";
    const { subject, text } = paymentEmail(event, locale, {
      orderNo: order.order_no,
      referenceCode: payment.reference_code,
      amount: format(event === "payment_approved" ? payment.actual_amount : payment.amount_local, payment.currency),
      currency: payment.currency,
      rejectReason: payment.reject_reason ?? undefined,
      confirmedAmount: format(payment.actual_amount, payment.currency),
      difference: format(Math.max(0, payment.amount_local - payment.actual_amount), payment.currency),
    });
    // 供应商在 24 小时窗口内对同一事件和收件人的重试去重，不新增业务表。
    const key = createHash("sha256").update(JSON.stringify([event, payment.id, deliveryRevision, id])).digest("hex");
    await sendEmail({ to: data.user.email, subject, text: text + link }, `payment/${key}`);
    delivered++;
  }
  if (!delivered) throw new Error("notification_recipient_missing");
}
