import { hmacSha256Hex, safeEqualStr } from "./crypto";
import { GatewayError, type Gateway } from "./types";

/**
 * MoMo 越南（One-time payment v2，captureWallet）。只收 VND 整数。
 * 文档：https://developers.momo.vn/v3/docs/payment/api/wallet/onetime
 * IPN 地址由下单请求的 ipnUrl 指定（<站点>/api/webhooks/gateway/momo），不需要在后台另填。
 */
function base(mode: "test" | "live") {
  return mode === "live" ? "https://payment.momo.vn" : "https://test-payment.momo.vn";
}

export const momoGateway: Gateway = {
  id: "momo",

  async createCheckout(cfg, input) {
    const partnerCode = cfg.publicConfig.partner_code;
    const { access_key: accessKey, secret_key: secretKey } = cfg.secrets;
    if (!partnerCode || !accessKey || !secretKey) throw new GatewayError("gateway_not_configured");
    if (input.currency !== "VND") throw new GatewayError("currency_unsupported");

    const amount = String(Math.round(input.amount));
    const orderId = input.sessionId;
    const requestId = input.sessionId;
    const orderInfo = input.description;
    const extraData = "";
    const requestType = "captureWallet";
    const raw = `accessKey=${accessKey}&amount=${amount}&extraData=${extraData}&ipnUrl=${input.notifyUrl}&orderId=${orderId}` +
      `&orderInfo=${orderInfo}&partnerCode=${partnerCode}&redirectUrl=${input.returnUrl}&requestId=${requestId}&requestType=${requestType}`;
    const signature = await hmacSha256Hex(secretKey, raw);

    const res = await fetch(`${base(cfg.mode)}/v2/gateway/api/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partnerCode, requestId, amount: Number(amount), orderId, orderInfo,
        redirectUrl: input.returnUrl, ipnUrl: input.notifyUrl, requestType, extraData,
        lang: input.locale === "vi" ? "vi" : "en", signature,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { resultCode?: number; payUrl?: string; message?: string };
    if (json.resultCode !== 0 || !json.payUrl) throw new GatewayError("gateway_create_failed", json.message);
    return { externalId: orderId, url: json.payUrl };
  },

  async parseWebhook(cfg, req) {
    const { access_key: accessKey, secret_key: secretKey } = cfg.secrets;
    if (!accessKey || !secretKey) throw new GatewayError("signature_invalid");
    const b = JSON.parse(req.body) as Record<string, string | number>;
    const v = (k: string) => (b[k] === undefined || b[k] === null ? "" : String(b[k]));
    const raw = `accessKey=${accessKey}&amount=${v("amount")}&extraData=${v("extraData")}&message=${v("message")}` +
      `&orderId=${v("orderId")}&orderInfo=${v("orderInfo")}&orderType=${v("orderType")}&partnerCode=${v("partnerCode")}` +
      `&payType=${v("payType")}&requestId=${v("requestId")}&responseTime=${v("responseTime")}&resultCode=${v("resultCode")}&transId=${v("transId")}`;
    if (!safeEqualStr(await hmacSha256Hex(secretKey, raw), v("signature"))) throw new GatewayError("signature_invalid");
    if (v("partnerCode") !== cfg.publicConfig.partner_code) throw new GatewayError("signature_invalid");
    if (v("resultCode") === "0") {
      return { kind: "succeeded", sessionId: v("orderId"), externalId: v("orderId"), amount: Number(v("amount")), currency: "VND", providerRef: v("transId") };
    }
    return { kind: "failed", sessionId: v("orderId"), externalId: v("orderId") };
  },

  ack() {
    return new Response(null, { status: 204 });
  },
};
