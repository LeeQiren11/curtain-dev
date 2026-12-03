import type { OnlineMethod } from "../catalog";
import { safeEqualStr } from "./crypto";
import { GatewayError, type Gateway } from "./types";

/**
 * Xendit 发票（托管收银页，印尼：GoPay、OVO、DANA、ShopeePay、QRIS、银行卡）。
 * 文档：https://developers.xendit.co/api-reference/#create-invoice
 * 回调：后台 Settings → Callbacks → Invoices paid 填 <站点>/api/webhooks/gateway/xendit ，
 *       用请求头 x-callback-token 与后台“Callback verification token”比对。
 */
const CHANNEL: Partial<Record<OnlineMethod, string>> = {
  gopay: "GOPAY", ovo: "OVO", dana: "DANA", shopeepay: "SHOPEEPAY", qris: "QRIS", card: "CREDIT_CARD",
};

export const xenditGateway: Gateway = {
  id: "xendit",

  async createCheckout(cfg, input) {
    const key = cfg.secrets.secret_key;
    if (!key) throw new GatewayError("gateway_not_configured");
    const channel = CHANNEL[input.method];
    if (!channel) throw new GatewayError("method_unavailable");
    const res = await fetch("https://api.xendit.co/v2/invoices", {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${key}:`)}`,
        "Content-Type": "application/json",
        "Idempotency-key": input.sessionId,
      },
      body: JSON.stringify({
        external_id: input.sessionId,
        amount: input.amount,
        currency: input.currency,
        description: input.description,
        payment_methods: [channel],
        success_redirect_url: input.returnUrl,
        failure_redirect_url: input.cancelUrl,
        invoice_duration: 86400,
        ...(input.customerEmail ? { payer_email: input.customerEmail } : {}),
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; invoice_url?: string; message?: string };
    if (!res.ok || !json.id || !json.invoice_url) throw new GatewayError("gateway_create_failed", json.message);
    return { externalId: json.id, url: json.invoice_url };
  },

  async parseWebhook(cfg, req) {
    const token = cfg.secrets.callback_token;
    if (!token || !safeEqualStr(req.headers.get("x-callback-token") ?? "", token)) throw new GatewayError("signature_invalid");
    const o = JSON.parse(req.body) as { id: string; external_id: string; status: string; paid_amount?: number; amount?: number; currency?: string; payment_id?: string };
    if (o.status === "PAID" || o.status === "SETTLED") {
      return { kind: "succeeded", sessionId: o.external_id, externalId: o.id, amount: Number(o.paid_amount ?? o.amount ?? 0),
        currency: (o.currency ?? "IDR").toUpperCase(), providerRef: o.payment_id ?? o.id, raw: { status: o.status } };
    }
    if (o.status === "EXPIRED") return { kind: "failed", sessionId: o.external_id, externalId: o.id };
    return { kind: "ignored" };
  },
};
