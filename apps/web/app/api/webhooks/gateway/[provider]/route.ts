import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isProvider } from "@/lib/payments/catalog";
import { GATEWAYS, loadGatewayConfigs } from "@/lib/payments/gateways";
import { GatewayError } from "@/lib/payments/gateways/types";

export const dynamic = "force-dynamic";

/**
 * 在线支付回调（Stripe / Xendit / MoMo / ZaloPay / Antom）。
 * 1. 按渠道验签（失败 401，不改任何数据）；
 * 2. 找到支付记录（payment_gateway_sessions），交给数据库 fn_gateway_payment_succeeded：
 *    金额与币种一致才确认付款单并推进订单，重复回调幂等。
 */
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  if (!isProvider(provider)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const body = await req.text();
  const admin = createAdminClient() as unknown as SupabaseClient;
  const cfg = (await loadGatewayConfigs(admin)).find((c) => c.provider === provider);
  if (!cfg) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const gw = GATEWAYS[provider];

  let evt;
  try {
    evt = await gw.parseWebhook(cfg, { body, headers: req.headers, path: new URL(req.url).pathname });
  } catch (e) {
    const code = e instanceof GatewayError ? e.message : "bad_request";
    return NextResponse.json({ error: code }, { status: code === "signature_invalid" ? 401 : 400 });
  }
  const ack = () => (gw.ack ? gw.ack() : NextResponse.json({ ok: true }));
  if (evt.kind === "ignored") return ack();

  // 找支付记录：优先用我们自己的编号，其次用网关单号
  let q = admin.from("payment_gateway_sessions").select("id, status").eq("provider", provider);
  if (evt.sessionId && /^[0-9a-f-]{36}$/i.test(evt.sessionId)) q = q.eq("id", evt.sessionId);
  else if (evt.externalId) q = q.eq("external_id", evt.externalId);
  else return ack();
  const { data: session } = await q.maybeSingle();
  if (!session) return ack();

  if (evt.kind === "failed") {
    if (session.status === "created") {
      await admin.from("payment_gateway_sessions").update({ status: "failed", completed_at: new Date().toISOString() }).eq("id", session.id);
    }
    return ack();
  }

  const { error } = await admin.rpc("fn_gateway_payment_succeeded", {
    p_session_id: session.id,
    p_provider_ref: evt.providerRef,
    p_amount: evt.amount,
    p_currency: evt.currency,
    p_result: (evt.raw ?? null) as object | null,
  });
  // 数据库出错时返回 500，让网关稍后重试
  if (error) return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  return ack();
}
