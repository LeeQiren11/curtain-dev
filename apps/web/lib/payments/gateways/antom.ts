import { fromMinorUnits, toMinorUnits, type OnlineMethod } from "../catalog";
import { rsaSign, rsaVerify } from "./crypto";
import { GatewayError, type Gateway } from "./types";

/**
 * Antom（蚂蚁国际，Alipay+）托管收银台：一个账户覆盖卡、Apple/Google Pay、支付宝、GoPay、DANA、MoMo、ZaloPay 等。
 * 文档：https://docs.antom.com/ac/cashierpay/HOSTEDCKP （createPaymentSession，返回 normalUrl）
 * 签名：RSA-SHA256，待签内容 "POST <path>\n<clientId>.<requestTime>.<body>"，
 *       请求头 Signature: algorithm=RSA256,keyVersion=1,signature=<urlencode(base64)>。
 * 通知：paymentNotifyUrl = <站点>/api/webhooks/gateway/antom ，用 Antom 公钥按同样格式验签。
 * 注意：按官方文档实现，正式启用前须用 Antom 沙箱跑通一笔。
 */
const PMT: Partial<Record<OnlineMethod, string>> = {
  card: "CARD", apple_pay: "APPLEPAY", google_pay: "GOOGLEPAY", alipay: "ALIPAY_CN",
  gopay: "GOPAY", dana: "DANA", momo: "MOMO", zalopay: "ZALOPAY",
};

const PATH = "/ams/api/v1/payments/createPaymentSession";

export const antomGateway: Gateway = {
  id: "antom",

  async createCheckout(cfg, input) {
    const clientId = cfg.publicConfig.client_id;
    const privateKey = cfg.secrets.private_key;
    if (!clientId || !privateKey) throw new GatewayError("gateway_not_configured");
    const pm = PMT[input.method];
    if (!pm) throw new GatewayError("method_unavailable");
    const domain = cfg.publicConfig.domain || "open-sea-global.alipay.com";
    const path = cfg.mode === "test" ? PATH.replace("/ams/api/", "/ams/sandbox/api/") : PATH;

    const body = JSON.stringify({
      productCode: "CASHIER_PAYMENT",
      productScene: "CHECKOUT_PAYMENT",
      paymentRequestId: input.sessionId,
      order: {
        referenceOrderId: input.orderNo,
        orderDescription: input.description,
        orderAmount: { currency: input.currency, value: String(toMinorUnits(input.amount, input.currency)) },
        ...(input.customerEmail ? { buyer: { buyerEmail: input.customerEmail } } : {}),
      },
      paymentAmount: { currency: input.currency, value: String(toMinorUnits(input.amount, input.currency)) },
      paymentMethod: { paymentMethodType: pm },
      paymentRedirectUrl: input.returnUrl,
      paymentNotifyUrl: input.notifyUrl,
      settlementStrategy: { settlementCurrency: "USD" },
      env: { terminalType: "WEB" },
    });
    const requestTime = String(Date.now());
    const sig = await rsaSign(privateKey, `POST ${path}\n${clientId}.${requestTime}.${body}`);
    const res = await fetch(`https://${domain}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "Client-Id": clientId,
        "Request-Time": requestTime,
        Signature: `algorithm=RSA256,keyVersion=1,signature=${encodeURIComponent(sig)}`,
      },
      body,
    });
    const json = (await res.json().catch(() => ({}))) as { result?: { resultStatus?: string; resultMessage?: string }; normalUrl?: string; paymentSessionId?: string };
    if (json.result?.resultStatus !== "S" || !json.normalUrl) throw new GatewayError("gateway_create_failed", json.result?.resultMessage);
    return { externalId: input.sessionId, url: json.normalUrl };
  },

  async parseWebhook(cfg, req) {
    const clientId = req.headers.get("client-id") ?? "";
    const requestTime = req.headers.get("request-time") ?? "";
    const sigHeader = req.headers.get("signature") ?? "";
    const sig = decodeURIComponent(/signature=([^,]+)/.exec(sigHeader)?.[1] ?? "");
    const pub = cfg.publicConfig.antom_public_key;
    if (!pub || !sig || clientId !== cfg.publicConfig.client_id) throw new GatewayError("signature_invalid");
    const ok = await rsaVerify(pub, `POST ${req.path}\n${clientId}.${requestTime}.${req.body}`, sig);
    if (!ok) throw new GatewayError("signature_invalid");

    const b = JSON.parse(req.body) as {
      notifyType?: string; result?: { resultStatus?: string }; paymentRequestId?: string; paymentId?: string;
      paymentAmount?: { currency: string; value: string };
    };
    if (b.notifyType !== "PAYMENT_RESULT") return { kind: "ignored" };
    if (b.result?.resultStatus === "S" && b.paymentAmount) {
      const cur = b.paymentAmount.currency.toUpperCase();
      return { kind: "succeeded", sessionId: b.paymentRequestId, externalId: b.paymentRequestId,
        amount: fromMinorUnits(Number(b.paymentAmount.value), cur), currency: cur, providerRef: b.paymentId ?? "" };
    }
    if (b.result?.resultStatus === "F") return { kind: "failed", sessionId: b.paymentRequestId, externalId: b.paymentRequestId };
    return { kind: "ignored" };
  },

  ack() {
    return Response.json({ result: { resultCode: "SUCCESS", resultStatus: "S", resultMessage: "success" } });
  },
};
