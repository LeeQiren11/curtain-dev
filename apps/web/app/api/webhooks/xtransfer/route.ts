import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/security/hmac";

/**
 * XTransfer 到账通知（预留）。
 * 目前只校验共享密钥并返回 202，不改动任何订单或付款单：按手册 9.5，自动通知只能作为
 * 财务确认的参考，正式确认到账仍由财务在后台完成。接入时在这里落库 bank_transactions 并做建议匹配。
 */
export async function POST(req: Request) {
  const secret = process.env.XTRANSFER_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const got = req.headers.get("x-webhook-secret") ?? "";
  if (!safeEqual(got, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // 读取但不处理正文，避免连接挂起
  await req.text().catch(() => "");
  return NextResponse.json({ accepted: true, note: "manual_review_required" }, { status: 202 });
}
