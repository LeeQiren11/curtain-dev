import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env.server";
import { safeEqual } from "@/lib/security/hmac";
import { unauthorized } from "@/lib/security/http";

/**
 * 付款状态变化通知（9.4）：由 Supabase Database Webhook（payments 表 UPDATE）触发。
 * 验签：Supabase Webhook 在“HTTP Headers”里配置 x-webhook-secret = PAYMENT_WEBHOOK_SECRET，
 *       这里做常量时间比较；失败返回 401 且不记录请求内容（14.4）。
 * TODO(T11): 按 status 变化分派通知事件（lib/notify/events.ts），模板按客户语言选择。
 */
export const dynamic = "force-dynamic";

type DbWebhook = { type: "INSERT" | "UPDATE" | "DELETE"; table: string; record: Record<string, unknown> | null; old_record: Record<string, unknown> | null };

export async function POST(req: Request) {
  const secret = serverEnv().PAYMENT_WEBHOOK_SECRET;
  const got = req.headers.get("x-webhook-secret") ?? "";
  if (!secret || !safeEqual(got, secret)) return unauthorized();

  const body = (await req.json().catch(() => null)) as DbWebhook | null;
  if (!body || body.table !== "payments" || body.type !== "UPDATE") return NextResponse.json({ ok: true, skipped: true });

  const before = body.old_record?.status;
  const after = body.record?.status;
  if (before === after) return NextResponse.json({ ok: true, skipped: true });

  // TODO(T11): submitted → payment_submitted；approved → payment_approved / payment_fully_paid；
  //            partial → payment_partial；rejected → payment_rejected
  return NextResponse.json({ ok: true, transition: `${String(before)}->${String(after)}` });
}
