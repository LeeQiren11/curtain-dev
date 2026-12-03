import { fromMinorUnits, toMinorUnits, type OnlineMethod } from "../catalog";
import { rsaSign, rsaVerify } from "./crypto";
import { GatewayError, type Gateway } from "./types";

/**
 * Antom（蚂蚁国际，Alipay+）托管收银台：一个账户覆盖卡、Apple/Google Pay、支付宝、GoPay、DANA、MoMo、ZaloPay 等。
 * 文档：https://docs.antom.com/ac/ams/session_cashier （createPaymentSession，返回托管收银台地址 normalUrl）
 * 签名：https://docs.antom.com/ac/ams/digital_signature ，SHA256withRSA，待签内容
 *       "POST <path>\n<clientId>.<requestTime>.<body>"，请求头 signature: algorithm=RSA256, keyVersion=1, signature=<urlencode(base64)>。
 * 测试与正式用同一路径，区别在 Client ID（测试为 SANDBOX_ 开头）和密钥。
 * 通知：paymentNotifyUrl = <站点>/api/webhooks/gateway/antom ，用 Antom 公钥按同样格式验签。
 * 注意：按官方文档实现，正式启用前须用 Antom 沙箱跑通一笔。
 */
/**
 * 直接指定付款方式时用的代码（文档已确认的值）。没有列出的方式（GoPay、MoMo、ZaloPay、DANA 等）
 * 不指定，客户在 Antom 收银台页面上自己选（收银台显示的方式在 Antom 后台开通）。
 */
const PMT: Partial<Record<OnlineMethod, string>> = {
  card: "CARD", apple_pay: "APPLEPAY", google_pay: "GOOGLEPAY", alipay: "ALIPAY_CN", shopeepay: "SHOPEEPAY_ID",
};
const LOCALE: Record<string, string> = { zh: "zh_CN", en: "en_US", vi: "vi_VN", id: "in_ID" };

const PATH = "/ams/api/v1/payments/createPaymentSession";

export const antomGateway: Gateway = {
  id: "antom",

  async createCheckout(cfg, input) {
    const clientId = cfg.publicConfig.client_id;
    const privateKey = cfg.secrets.private_key;
    if (!clientId || !privateKey) throw new GatewayError("gateway_not_configured");
    const pm = PMT[input.method];
    const domain = (cfg.publicConfig.domain || "open-sea-global.alipay.com").replace(/^https?:\/\//, "").replace(/\/+$/, "");
    const path = PATH;
    const value = String(toMinorUnits(input.amount, input.currency));

    const body = JSON.stringify({
      productCode: "CASHIER_PAYMENT",
      paymentRequestId: input.sessionId,
      order: {
        referenceOrderId: input.orderNo,
        orderDescription: input.description,
        orderAmount: { currency: input.currency, value },
        ...(input.customerEmail ? { buyer: { buyerEmail: input.customerEmail } } : {}),
      },
      paymentAmount: { currency: input.currency, value },
      ...(pm ? { paymentMethod: { paymentMethodType: pm } } : {}),
      paymentRedirectUrl: input.returnUrl,
      paymentNotifyUrl: input.notifyUrl,
      settlementStrategy: { settlementCurrency: "USD" },
      env: { terminalType: "WEB" },
      locale: LOCALE[input.locale] ?? "en_US",
    });
    const requestTime = String(Date.now());
    const sig = await rsaSign(privateKey, `POST ${path}\n${clientId}.${requestTime}.${body}`);
    const res = await fetch(`https://${domain}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "Client-Id": clientId,
        "Request-Time": requestTime,
        Signature: `algorithm=RSA256, keyVersion=1, signature=${encodeURIComponent(sig)}`,
      },
      body,
    });
    const json = (await res.json().catch(() => ({}))) as {
      result?: { resultStatus?: string; resultMessage?: string }; normalUrl?: string; redirectUrl?: string; paymentSessionId?: string };
    const url = json.normalUrl ?? json.redirectUrl;
    if (json.result?.resultStatus !== "S" || !url) throw new GatewayError("gateway_create_failed", json.result?.resultMessage);
    return { externalId: input.sessionId, url };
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
