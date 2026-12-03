import "server-only";
import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env.server";
import { hmacSha256Hex, safeEqual } from "./hmac";
import { clientIpFromHeaders } from "./client-ip";

/** 统一的 401：不带任何细节（14.4：失败返回 401，不记录敏感内容） */
export const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
export const badRequest = (code = "bad_request") => NextResponse.json({ error: code }, { status: 400 });
export const forbidden = () => NextResponse.json({ error: "forbidden" }, { status: 403 });
export const tooMany = () => NextResponse.json({ error: "rate_limited" }, { status: 429 });

/** Worker 内部定时任务令牌：HMAC(SUPABASE_SERVICE_ROLE_KEY, "cron:v1:<UTC 小时>")，与 cloudflare-worker.ts 一致 */
export function internalCronToken(key: string, at: Date): string {
  return hmacSha256Hex(key, `cron:v1:${at.toISOString().slice(0, 13)}`);
}

/**
 * 定时任务鉴权：Authorization: Bearer <CRON_SECRET>（外部 crontab）；
 * 或 Cloudflare Worker 的 scheduled() 内部调用时带的小时令牌（当前或上一小时有效，不需要另设密钥）。
 */
export function isCronAuthorized(req: Request, now: Date = new Date()): boolean {
  const env = serverEnv();
  const header = req.headers.get("authorization") ?? "";
  if (env.CRON_SECRET && safeEqual(header, `Bearer ${env.CRON_SECRET}`)) return true;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return false;
  const prev = new Date(now.getTime() - 3_600_000);
  return safeEqual(header, `Bearer ${internalCronToken(key, now)}`) || safeEqual(header, `Bearer ${internalCronToken(key, prev)}`);
}

/** 取客户端 IP（只信任 Cloudflare 头，见 lib/security/client-ip.ts） */
export function clientIp(req: Request): string {
  return clientIpFromHeaders((name) => req.headers.get(name));
}
