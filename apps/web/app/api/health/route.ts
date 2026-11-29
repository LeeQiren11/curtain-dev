import { NextResponse } from "next/server";

// 存活检查：给免费的可用性监控（或 Docker healthcheck）使用，不访问数据库
export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({ ok: true, time: new Date().toISOString() });
}
