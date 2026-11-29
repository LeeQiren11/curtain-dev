import { NextResponse } from "next/server";
import { isCronAuthorized, unauthorized } from "@/lib/security/http";
import { callRpc } from "@/lib/rpc";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 付款定时任务（9.3 第 6 条、9.4）。建议每 30 分钟调用一次（服务器 crontab）。
 * 请求头：Authorization: Bearer <CRON_SECRET>
 * 已实现：首付款单超过 payment_expire_hours 未提交凭证 → fn_expire_unpaid_orders 取消订单（payment_timeout）。
 * 未实现（TODO(T11)）：凭证超过 review_reminder_hours 未审核的管理员提醒（需通知机制，见 F1）。
 * 尾款超时只提醒不取消（Q11），由 fn_expire_unpaid_orders 的条件保证。
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return unauthorized();
  const r = await callRpc<number>(createAdminClient(), "fn_expire_unpaid_orders");
  if (!r.ok) return NextResponse.json({ ok: false, error: r.code }, { status: 500 });
  return NextResponse.json({ ok: true, cancelled: r.data ?? 0 });
}
export const POST = GET;
