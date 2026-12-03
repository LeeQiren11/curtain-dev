"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { appBaseUrl } from "@/lib/env.server";
import { parseErrorCode } from "@/lib/rpc";
import { isOnlineMethod } from "@/lib/payments/catalog";
import { availableMethods, GATEWAYS, loadGatewayConfigs } from "@/lib/payments/gateways";
import { GatewayError } from "@/lib/payments/gateways/types";

export type StartPaymentResult =
  | { ok: true; redirectUrl?: string }
  | { ok: false; error: string };

type StartRow = {
  session_id?: string; charge_amount?: number; charge_currency?: string; order_no?: string;
  reference_code?: string; kind?: string;
};

/**
 * 客户选择付款方式（订单页）。
 *   bank_transfer：只记录方式与手续费，页面继续显示 XTransfer 收款信息与凭证上传。
 *   在线方式：数据库加手续费并建支付记录 → 调网关建收银台 → 返回跳转地址。
 * 金额全部由数据库 fn_payment_start 计算，这里不接受浏览器传来的金额。
 */
export async function startPaymentAction(input: { paymentId: string; method: string; locale: string }): Promise<StartPaymentResult> {
  const paymentId = input.paymentId.trim();
  const method = input.method.trim();
  if (!paymentId || (method !== "bank_transfer" && !isOnlineMethod(method))) return { ok: false, error: "method_invalid" };

  const db = (await createClient()) as unknown as SupabaseClient;
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return { ok: false, error: "unauthenticated" };

  if (method === "bank_transfer") {
    const { error } = await db.rpc("fn_payment_start", { p_payment_id: paymentId, p_method: method, p_provider: null });
    if (error) return { ok: false, error: parseErrorCode(error.message) };
    revalidatePath("/[locale]/orders/[id]", "page");
    return { ok: true };
  }

  // 找出该订单国家下负责此方式的渠道
  const { data: pay } = await db.from("payments").select("id, order_id, orders(country_code, id)").eq("id", paymentId).maybeSingle();
  const order = (pay as { orders?: { country_code: string; id: string } | null } | null)?.orders;
  if (!order) return { ok: false, error: "payment_not_found" };

  const admin = createAdminClient() as unknown as SupabaseClient;
  const configs = await loadGatewayConfigs(admin);
  const cfg = availableMethods(configs, order.country_code).get(method as never);
  if (!cfg) return { ok: false, error: "method_unavailable" };

  const { data, error } = await db.rpc("fn_payment_start", { p_payment_id: paymentId, p_method: method, p_provider: cfg.provider });
  if (error) return { ok: false, error: parseErrorCode(error.message) };
  const row = data as StartRow;
  if (!row.session_id || !row.charge_amount || !row.charge_currency) return { ok: false, error: "unknown_error" };

  const base = appBaseUrl();
  const orderUrl = `${base}/${input.locale}/orders/${order.id}`;
  try {
    const res = await GATEWAYS[cfg.provider].createCheckout(cfg, {
      sessionId: row.session_id,
      orderNo: row.order_no ?? "",
      referenceCode: row.reference_code ?? "",
      kind: row.kind ?? "full",
      method: method as never,
      amount: Number(row.charge_amount),
      currency: row.charge_currency,
      description: `Veluno ${row.order_no ?? ""} ${row.kind ?? ""} ${row.reference_code ?? ""}`.trim(),
      returnUrl: `${orderUrl}?pay=return&s=${row.session_id}`,
      cancelUrl: `${orderUrl}?pay=cancel`,
      notifyUrl: `${base}/api/webhooks/gateway/${cfg.provider}`,
      locale: input.locale,
      customerEmail: auth.user.email ?? null,
    });
    await admin.from("payment_gateway_sessions").update({ external_id: res.externalId, checkout_url: res.url }).eq("id", row.session_id);
    return { ok: true, redirectUrl: res.url };
  } catch (e) {
    const code = e instanceof GatewayError ? e.message : "gateway_create_failed";
    const detail = e instanceof GatewayError ? e.detail : undefined;
    await admin.from("payment_gateway_sessions")
      .update({ status: "failed", completed_at: new Date().toISOString(), result: { error: code, detail: detail ?? null } })
      .eq("id", row.session_id);
    return { ok: false, error: code };
  }
}
