import "server-only";
import { z } from "zod";
import { assertProductionEnv } from "./env.rules";

/**
 * 服务端环境变量（手册 14.1）。所有服务端代码只从这里取值，不直接读 process.env。
 * import "server-only" 保证本文件一旦被浏览器端代码引用，构建就会失败。
 * 采用“用到时再校验”：未配置的可选服务（Chatwoot、邮件、翻译）不影响站点启动。
 */
const schema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  // 开发环境可回退本机地址；生产环境由 env.rules.ts 强制显式配置且不得指向本机（A7）
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  CHATWOOT_API_TOKEN: z.string().optional(),
  CHATWOOT_WEBHOOK_SECRET: z.string().optional(),
  CHATWOOT_IDENTITY_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  TRANSLATE_PROVIDER: z.enum(["deepseek", "workers-ai"]).optional(),
  DEEPSEEK_API_KEY: z.string().optional(),
  TRANSLATE_DAILY_LIMIT: z.coerce.number().int().positive().optional(),
  // 开发环境未填时用 mock；生产环境必须显式填写（A2，见 env.rules.ts）
  GPS_PROVIDER: z.enum(["mock", "tive"]).default("mock"),
  GPS_API_KEY: z.string().optional(),
  GPS_WEBHOOK_SECRET: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  CS_SIDEBAR_SIGNING_SECRET: z.string().optional(),
  // 社交账号登录（0020）。成对填写后登录/注册页才显示对应按钮，见 docs/SOCIAL-LOGIN.md
  WECHAT_APP_ID: z.string().optional(), // 微信开放平台「网站应用」：电脑扫码登录
  WECHAT_APP_SECRET: z.string().optional(),
  WECHAT_MP_APP_ID: z.string().optional(), // 微信公众号（服务号）：在微信里打开网站时一键登录，可选
  WECHAT_MP_APP_SECRET: z.string().optional(),
  ZALO_APP_ID: z.string().optional(),
  ZALO_APP_SECRET: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_OTP_TEMPLATE: z.string().optional(), // Meta 审核通过的「身份验证」模板名
  WHATSAPP_OTP_LANG: z.string().default("en"),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (!cached) {
    // 空字符串视为未配置
    const raw = Object.fromEntries(
      Object.keys(schema.shape).map((k) => [k, process.env[k] === "" ? undefined : process.env[k]]),
    );
    assertProductionEnv({ ...raw, NODE_ENV: process.env.NODE_ENV, NEXT_PHASE: process.env.NEXT_PHASE });
    cached = schema.parse(raw);
  }
  return cached;
}

/** 站点地址（邮件与回调链接用）。生产环境的有效性已由 assertProductionEnv 保证。 */
export function appBaseUrl(): string {
  return serverEnv().APP_BASE_URL.replace(/\/+$/, "");
}

/** 取必填变量；缺失时抛出明确错误（不打印值）。 */
export function requireEnv<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const v = serverEnv()[key];
  if (v === undefined || v === null || v === "") {
    throw new Error(`env_missing: ${String(key)}`);
  }
  return v as NonNullable<ServerEnv[K]>;
}
