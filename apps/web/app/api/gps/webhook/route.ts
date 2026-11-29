import { NextResponse } from "next/server";
import { getGpsProvider } from "@/lib/gps";
import { ingestPoints } from "@/lib/gps/ingest";
import { unauthorized } from "@/lib/security/http";

/** GPS 供应商推送（13.3）：签名校验在各供应商适配器的 parseWebhook 中完成；失败一律 401。 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let points;
  try {
    points = await getGpsProvider().parseWebhook(req);
  } catch {
    return unauthorized();
  }
  const r = await ingestPoints(points);
  return NextResponse.json({ ok: true, ...r });
}
