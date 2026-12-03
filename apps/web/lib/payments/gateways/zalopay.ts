import { hmacSha256Hex, safeEqualStr } from "./crypto";
import { GatewayError, type Gateway } from "./types";

/**
 * ZaloPay 越南（Gateway v2 /v2/create）。只收 VND 整数。
 * 文档：https://docs.zalopay.vn/v2/general/overview.html
 * 回调地址由下单请求的 callback_url 指定（<站点>/api/webhooks/gateway/zalopay）。
 * 下单 mac 用 key1，回调 mac 用 key2。
 */
function base(mode: "test" | "live") {
  return mode === "live" ? "https://openapi.zalopay.vn" : "https://sb-openapi.zalopay.vn";
}

/** app_trans_id 规定为 yymmdd_xxx（越南时区日期） */
function appTransId(sessionId: string): string {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, "");
  return `${ymd}_${sessionId.replace(/-/g, "").slice(0, 32)}`;
}

export const zalopayGateway: Gateway = {
  id: "zalopay",

  async createCheckout(cfg, input) {
    const appId = cfg.publicConfig.app_id;
    const key1 = cfg.secrets.key1;
    if (!appId || !key1) throw new GatewayError("gateway_not_configured");
    if (input.currency !== "VND") throw new GatewayError("currency_unsupported");

    const transId = appTransId(input.sessionId);
    const appTime = Date.now();
    const amount = Math.round(input.amount);
    const appUser = "veluno";
    const embedData = JSON.stringify({ redirecturl: input.returnUrl, session_id: input.sessionId });
    const item = "[]";
    const mac = await hmacSha256Hex(key1, `${appId}|${transId}|${appUser}|${amount}|${appTime}|${embedData}|${item}`);

    const body = new URLSearchParams({
      app_id: appId, app_user: appUser, app_trans_id: transId, app_time: String(appTime), amount: String(amount),
      item, embed_data: embedData, description: input.description, bank_code: "", callback_url: input.notifyUrl, mac,
    });
    const res = await fetch(`${base(cfg.mode)}/v2/create`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = (await res.json().catch(() => ({}))) as { return_code?: number; order_url?: string; return_message?: string };
    if (json.return_code !== 1 || !json.order_url) throw new GatewayError("gateway_create_failed", json.return_message);
    return { externalId: transId, url: json.order_url };
  },

  async parseWebhook(cfg, req) {
    const key2 = cfg.secrets.key2;
    if (!key2) throw new GatewayError("signature_invalid");
    const b = JSON.parse(req.body) as { data: string; mac: string; type?: number };
    if (!safeEqualStr(await hmacSha256Hex(key2, b.data), b.mac ?? "")) throw new GatewayError("signature_invalid");
    const d = JSON.parse(b.data) as { app_id: number | string; app_trans_id: string; amount: number; zp_trans_id: number | string; embed_data?: string };
    if (String(d.app_id) !== String(cfg.publicConfig.app_id)) throw new GatewayError("signature_invalid");
    let sessionId: string | undefined;
    try { sessionId = (JSON.parse(d.embed_data ?? "{}") as { session_id?: string }).session_id; } catch { sessionId = undefined; }
    return { kind: "succeeded", sessionId, externalId: d.app_trans_id, amount: Number(d.amount), currency: "VND", providerRef: String(d.zp_trans_id) };
  },

  ack() {
    return Response.json({ return_code: 1, return_message: "success" });
  },
};
