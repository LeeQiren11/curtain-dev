import "server-only";
import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env.server";
import { safeEqual } from "./hmac";
import { clientIpFromHeaders } from "./client-ip";

/** 统一的 401：不带任何细节（14.4：失败返回 401，不记录敏感内容） */
export const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
export const badRequest = (code = "bad_request") => NextResponse.json({ error: code }, { status: 400 });
export const forbidden = () => NextResponse.json({ error: "forbidden" }, { status: 403 });
export const tooMany = () => NextResponse.json({ error: "rate_limited" }, { status: 429 });

/** 定时任务鉴权：Authorization: Bearer <CRON_SECRET>（Vercel Cron 与服务器 crontab 都用这个格式） */
export function isCronAuthorized(req: Request): boolean {
  const secret = serverEnv().CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  return Boolean(secret) && safeEqual(header, `Bearer ${secret}`);
}

/** 取客户端 IP（只信任 Cloudflare 头，见 lib/security/client-ip.ts） */
export function clientIp(req: Request): string {
  return clientIpFromHeaders((name) => req.headers.get(name));
}
