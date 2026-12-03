import { NextResponse } from "next/server";
import { isCronAuthorized, unauthorized } from "@/lib/security/http";
import { callRpc } from "@/lib/rpc";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/notify/email";

/**
 * 订单与付款定时任务（9.3 第 6 条、9.4、8.3）。Cloudflare Worker 每 30 分钟调用一次（cloudflare-worker.ts）。
 * 请求头：Authorization: Bearer <CRON_SECRET>
 *   1. 首付款单超过 payment_expire_hours 未提交凭证 → fn_expire_unpaid_orders 取消订单（payment_timeout）。
 *      尾款超时只提醒不取消（Q11），由 fn_expire_unpaid_orders 的条件保证。
 *   2. 送达满 auto_complete_days 天 → fn_auto_complete_orders 自动完成。
 *   3. 凭证超过 review_reminder_hours 未审核 → 邮件提醒管理员（payment_review_overdue，每天最多一次；未配置邮件时跳过）。
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return unauthorized();
  const admin = createAdminClient();
  const expired = await callRpc<number>(admin, "fn_expire_unpaid_orders");
  if (!expired.ok) return NextResponse.json({ ok: false, error: expired.code }, { status: 500 });
  const completed = await callRpc<number>(admin, "fn_auto_complete_orders");

  let reminded: number | string = 0;
  const overdue = await callRpc<{ reference_code: string; order_no: string; country_code: string; amount_usd: number; submitted_at: string }[]>(admin, "fn_overdue_payment_reviews");
  if (overdue.ok && (overdue.data ?? []).length > 0) {
    try {
      const { data: admins } = await admin.from("profiles").select("id").eq("role", "admin").eq("is_active", true);
      const emails: string[] = [];
      for (const a of admins ?? []) {
        const { data } = await admin.auth.admin.getUserById(a.id);
        if (data.user?.email) emails.push(data.user.email);
      }
      if (emails.length) {
        const rows = overdue.data!;
        const day = new Date().toISOString().slice(0, 10);
        await sendEmail({
          to: emails,
          subject: `付款凭证待审核超时 ${rows.length} 笔 / ${rows.length} payment proofs awaiting review`,
          text: [
            `以下付款凭证提交后超过提醒时限仍未审核，请到 财务 → 付款审核 处理：`,
            ...rows.map((r) => `${r.order_no} · ${r.reference_code} · ${r.country_code} · USD ${Number(r.amount_usd).toFixed(2)} · ${r.submitted_at.slice(0, 16).replace("T", " ")} UTC`),
          ].join("\n"),
        }, `payment-review-overdue-${day}`);
        reminded = rows.length;
      }
    } catch (e) {
      reminded = e instanceof Error ? e.message.slice(0, 60) : "email_failed"; // 未配置邮件时不影响其他任务
    }
  }
  return NextResponse.json({ ok: true, cancelled: expired.data ?? 0, completed: completed.ok ? completed.data : completed.code, reminded });
}
export const POST = GET;
