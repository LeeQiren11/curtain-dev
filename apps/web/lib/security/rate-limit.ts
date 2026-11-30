/**
 * 访问频率限制（14.4）——两层：
 *   1. Cloudflare 规则（推荐，零代码，挡在源站之前）；
 *   2. 本模块：进程内固定窗口计数，单实例部署（一台服务器）即可生效，无需 Redis。
 * 多实例/Serverless 下本模块只能“尽力而为”，届时以 Cloudflare 规则为准。
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) sweep(now);
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

function sweep(now: number) {
  for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
}

/** 各接口的默认额度，集中在此便于调整 */
export const LIMITS = {
  upload: { limit: 20, windowMs: 60_000 },
  chatIdentity: { limit: 30, windowMs: 60_000 },
  translate: { limit: 60, windowMs: 60_000 },
  // 登录/注册/找回密码按邮箱计（14.4）。进程内计数，单实例有效；多实例以 Cloudflare 规则为准。
  auth: { limit: 10, windowMs: 60_000 },
} as const;
