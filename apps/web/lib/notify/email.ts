import "server-only";
import { serverEnv } from "@/lib/env.server";

/**
 * 邮件发送（第 3 章：Resend 或企业邮箱 SMTP）。
 * - 配置 RESEND_API_KEY：用 Resend 的 HTTP 接口（不引入 SDK）；
 * - 都没配置：开发环境打印到控制台，生产环境抛错；
 * - SMTP：TODO(T11) 如选企业邮箱，需新增 nodemailer 依赖（按第 0 章规则先说明理由）。
 * 日志中不得出现完整银行账号、凭证地址、令牌（14.4），因此这里只记录收件人和主题。
 */
export type Email = { to: string | string[]; subject: string; html: string; text?: string };

export async function sendEmail(mail: Email): Promise<void> {
  const env = serverEnv();
  if (env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, ...mail }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`email_send_failed: ${res.status}`);
    return;
  }
  if (env.SMTP_URL) throw new Error("email_smtp_not_implemented");
  if (process.env.NODE_ENV === "production") throw new Error("email_not_configured");
  console.info(`[email:dev] to=${String(mail.to)} subject=${mail.subject}`);
}
