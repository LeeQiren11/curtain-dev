import { NextResponse } from "next/server";
import { isCronAuthorized, unauthorized } from "@/lib/security/http";
import { syncActiveTags } from "@/lib/gps/ingest";

/**
 * GPS 轮询兜底（13.3）：每 30–60 分钟拉取在用贴片的最新轨迹，防止 Webhook 丢失。
 * 请求头：Authorization: Bearer <CRON_SECRET>
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return unauthorized();
  const result = await syncActiveTags();
  return NextResponse.json({ ok: true, ...result });
}
export const POST = GET;
