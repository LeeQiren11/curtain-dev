import type { GpsPoint, GpsProvider } from "../types";

/**
 * 快货运（kuaihuoyun）适配 —— 物流 GPS 追踪。
 *
 * 供应商定位：多式联运 TMS，GPS/北斗/IoT 多源定位是其中一项能力。
 * 数据模型与我们不同：他们按「受理单 / 车次 + 设备」组织，不直接按贴片编号查轨迹。
 * 因此接入时需要一层映射（贴片编号 ↔ 设备号 ↔ 受理单），见文末待确认清单。
 *
 * 已实现（有公开文档依据）：
 *   - 签名：sign = Base64(HMAC-SHA1(报文体, secret))，放在请求头 sign，配合 appid
 *   - 传输：POST {baseUrl}{method}，JSON 体，返回 {code:"00000", data}
 *   - 错误：非 00000 或 HTTP 失败统一抛 gps_provider_error，由上层记日志并跳过本批
 *
 * 未实现（缺文档，按手册 13.1「没有文档不要猜接口」）：
 *   - 轨迹查询 / 最新位置的具体 method 名与返回字段
 *   - 订阅回调（webhook）的报文结构与验签方式
 *   - 设备绑定与解绑的调用时机
 * 拿到正式环境 appid/secret 与接口文档后，只需补齐下面四个方法，其余代码不用动。
 */

export type KhyConfig = { appid: string; secret: string; baseUrl: string };

const DEFAULT_BASE_URL = "https://tosb-gateway.wlhyos.com/tosb/";

/** Base64(HMAC-SHA1(content, secret))。Web Crypto 实现在 Worker 与 Node 18+ 都可用。 */
export async function khySign(content: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(content));
  const bytes = new Uint8Array(signature);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

type KhyResponse = { code?: string; message?: string; data?: unknown };

/** 调用快货运 Open Api。method 形如 "driver/create"（相对路径，不含 baseUrl）。 */
export async function khyCall(config: KhyConfig, method: string, payload: unknown): Promise<unknown> {
  const baseUrl = config.baseUrl.endsWith("/") ? config.baseUrl : `${config.baseUrl}/`;
  const body = JSON.stringify(payload ?? {});
  const sign = await khySign(body, config.secret);
  const res = await fetch(`${baseUrl}${method.replace(/^\//, "")}`, {
    method: "POST",
    headers: { "content-type": "application/json", appid: config.appid, sign },
    body,
  });
  if (!res.ok) throw new Error(`gps_provider_error: kuaihuoyun_http_${res.status}`);

  const json = (await res.json().catch(() => null)) as KhyResponse | null;
  if (!json || json.code !== "00000") {
    throw new Error(`gps_provider_error: kuaihuoyun_${json?.code ?? "bad_response"}`);
  }
  return json.data;
}

export function createKuaihuoyunProvider(config: KhyConfig): GpsProvider {
  // 传输层已就绪：补齐任一方法时直接调用 khyCall(config, "<method>", payload)
  void config;

  const notDocumented = (what: string) => {
    throw new Error(`gps_provider_not_implemented: kuaihuoyun_${what}（缺接口文档，见 lib/gps/providers/kuaihuoyun.ts 顶部清单）`);
  };

  return {
    name: "kuaihuoyun",

    // 待文档确认：设备是否存在、是否绑定在途受理单
    validateTag: async () => notDocumented("validate_tag"),

    // 待文档确认：设备绑定到受理单的调用时机与幂等性
    activate: async () => notDocumented("activate"),

    // 待文档确认：按设备/受理单取最新定位
    getLastPosition: async (): Promise<GpsPoint | null> => notDocumented("last_position"),

    // 待文档确认：区间轨迹查询（含分页与时间字段名）
    getTrack: async (): Promise<GpsPoint[]> => notDocumented("track"),

    // 待文档确认：订阅回调的报文结构与验签（是否也用 HMAC-SHA1 + appid）
    parseWebhook: async (): Promise<GpsPoint[]> => notDocumented("webhook"),
  };
}

/** 仅测试与自检使用：确认签名与 Node 的 createHmac('sha1') 结果一致。 */
export const __internal = { DEFAULT_BASE_URL };
