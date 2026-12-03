import { fromMinorUnits, toMinorUnits, type OnlineMethod } from "../catalog";
import { hmacSha256Hex, safeEqualStr } from "./crypto";
import { GatewayError, type Gateway } from "./types";

/**
 * Stripe Checkout（托管收银台）。信用卡页面会自动显示 Apple Pay / Google Pay（浏览器支持时）。
 * 文档：https://docs.stripe.com/api/checkout/sessions/create ，回调验签：https://docs.stripe.com/webhooks#verify-manually
 * 后台 Webhook 地址：<站点>/api/webhooks/gateway/stripe ，事件勾选
 *   checkout.session.completed、checkout.session.async_payment_succeeded、
 *   checkout.session.async_payment_failed、checkout.session.expired
 */
const PMT: Record<OnlineMethod, string | null> = {
  card: "card", apple_pay: "card", google_pay: "card",
  alipay: "alipay", wechat_pay: "wechat_pay", grabpay: "grabpay", gopay: "gopay",
  ovo: null, dana: null, shopeepay: null, qris: null, momo: null, zalopay: null,
};

const LOCALES = new Set(["en", "zh", "vi", "id"]);

export const stripeGateway: Gateway = {
  id: "stripe",

  async createCheckout(cfg, input) {
    const key = cfg.secrets.secret_key;
    if (!key) throw new GatewayError("gateway_not_configured");
    const pmt = PMT[input.method];
    if (!pmt) throw new GatewayError("method_unavailable");

    const f = new URLSearchParams();
    f.set("mode", "payment");
    f.set("client_reference_id", input.sessionId);
    f.set("metadata[session_id]", input.sessionId);
    f.set("metadata[order_no]", input.orderNo);
    f.set("payment_intent_data[metadata][session_id]", input.sessionId);
    f.set("payment_intent_data[description]", input.description);
    f.set("success_url", input.returnUrl);
    f.set("cancel_url", input.cancelUrl);
    f.set("payment_method_types[0]", pmt);
    if (pmt === "wechat_pay") f.set("payment_method_options[wechat_pay][client]", "web");
    f.set("line_items[0][quantity]", "1");
    f.set("line_items[0][price_data][currency]", input.currency.toLowerCase());
    f.set("line_items[0][price_data][unit_amount]", String(toMinorUnits(input.amount, input.currency)));
    f.set("line_items[0][price_data][product_data][name]", input.description);
    if (input.customerEmail) f.set("customer_email", input.customerEmail);
    f.set("locale", LOCALES.has(input.locale) ? (input.locale === "zh" ? "zh" : input.locale) : "auto");

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": input.sessionId,
      },
      body: f.toString(),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; url?: string; error?: { message?: string } };
    if (!res.ok || !json.id || !json.url) throw new GatewayError("gateway_create_failed", json.error?.message);
    return { externalId: json.id, url: json.url };
  },

  async parseWebhook(cfg, req) {
    const secret = cfg.secrets.webhook_secret;
    if (!secret) throw new GatewayError("signature_invalid");
    const header = req.headers.get("stripe-signature") ?? "";
    const parts = header.split(",").map((p) => p.split("=") as [string, string]);
    const t = parts.find(([k]) => k === "t")?.[1];
    const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
    if (!t || sigs.length === 0) throw new GatewayError("signature_invalid");
    if (Math.abs(Date.now() / 1000 - Number(t)) > 600) throw new GatewayError("signature_invalid");
    const expected = await hmacSha256Hex(secret, `${t}.${req.body}`);
    if (!sigs.some((s) => safeEqualStr(s, expected))) throw new GatewayError("signature_invalid");

    const evt = JSON.parse(req.body) as {
      type: string;
      data: { object: { id: string; client_reference_id?: string; metadata?: Record<string, string>; payment_status?: string;
        amount_total?: number; currency?: string; payment_intent?: string | null } };
    };
    const o = evt.data.object;
    const sessionId = o.client_reference_id ?? o.metadata?.session_id;
    const currency = (o.currency ?? "").toUpperCase();
    if ((evt.type === "checkout.session.completed" && o.payment_status === "paid") || evt.type === "checkout.session.async_payment_succeeded") {
      return { kind: "succeeded", sessionId, externalId: o.id, currency,
        amount: fromMinorUnits(o.amount_total ?? 0, currency), providerRef: o.payment_intent ?? o.id, raw: { type: evt.type } };
    }
    if (evt.type === "checkout.session.async_payment_failed" || evt.type === "checkout.session.expired") {
      return { kind: "failed", sessionId, externalId: o.id };
    }
    return { kind: "ignored" };
  },
};
