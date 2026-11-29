import "server-only";
import { serverEnv } from "@/lib/env.server";

/**
 * 邮件发送（第 3 章：Resend 或企业邮箱 SMTP）。
 * - 配置 RESEND_API_KEY：用 Resend 的 HTTP 接口（不引入 SDK）；
 * - 都没配置：开发环境打印到控制台，生产环境抛错；
 * - SMTP：TODO(T11) 如选企业邮箱，需新增 nodemailer 依赖（按第 0 章规则先说明理由）。
 * 日志不包含收件人、主题、银行账号、凭证地址或令牌。
 */
export type Email = { to: string | string[]; subject: string; html?: string; text?: string };

export async function sendEmail(mail: Email, idempotencyKey?: string): Promise<void> {
  const env = serverEnv();
  if (env.RESEND_API_KEY) {
    if (!env.MAIL_FROM) throw new Error("email_sender_not_configured");
    const headers: Record<string, string> = { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" };
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({ from: env.MAIL_FROM, ...mail }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`email_send_failed: ${res.status}`);
    return;
  }
  if (env.SMTP_URL) throw new Error("email_smtp_not_implemented");
  if (process.env.NODE_ENV === "production") throw new Error("email_not_configured");
  console.info("[email:dev] delivery simulated");
}
