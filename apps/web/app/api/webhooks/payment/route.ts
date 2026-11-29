import { NextResponse } from "next/server";
import { z } from "zod";
import { serverEnv } from "@/lib/env.server";
import { safeEqual } from "@/lib/security/hmac";
import { unauthorized } from "@/lib/security/http";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchPaymentNotification } from "@/lib/notify/dispatch";
import { paymentTransition } from "@/lib/notify/payment-transition";

export const dynamic = "force-dynamic";
const payload = z.object({
  schema: z.literal("public"),
  table: z.literal("payments"),
  type: z.literal("UPDATE"),
  record: z.object({ id: z.guid(), status: z.string(), submitted_at: z.string().nullable(), reviewed_at: z.string().nullable() }),
  old_record: z.object({ status: z.string() }),
});

export async function POST(req: Request) {
  const secret = serverEnv().PAYMENT_WEBHOOK_SECRET;
  if (!secret || !safeEqual(req.headers.get("x-webhook-secret") ?? "", secret)) return unauthorized();

  const parsed = payload.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  const { record, old_record: previous } = parsed.data;
  const event = paymentTransition(previous.status, record.status);
  if (!event) return NextResponse.json({ ok: true, skipped: true });

  try {
    const admin = createAdminClient();
    const { data: payment, error } = await admin.from("payments")
      .select("id, order_id, status, submitted_at, reviewed_at, amount_local, currency, reference_code, reject_reason, actual_amount")
      .eq("id", record.id).maybeSingle();
    if (error) throw error;
    const timeMatches = (a: string | null, b: string | null) => a === b || (a !== null && b !== null && Date.parse(a) === Date.parse(b));
    if (!payment || payment.status !== record.status || !timeMatches(payment.submitted_at, record.submitted_at) ||
        (event !== "payment_submitted" && !timeMatches(payment.reviewed_at, record.reviewed_at))) {
      return NextResponse.json({ ok: true, skipped: true });
    }
    const { data: order, error: orderError } = await admin.from("orders")
      .select("id, order_no, customer_id, country_code").eq("id", payment.order_id).single();
    if (orderError) throw orderError;
    // 付款确认邮件与整单付清的站内信是独立事件（F1）。
    await dispatchPaymentNotification(payment, order, event);
    return NextResponse.json({ ok: true, event });
  } catch {
    return NextResponse.json({ ok: false, error: "notification_failed" }, { status: 502 });
  }
}
