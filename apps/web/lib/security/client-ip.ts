/**
 * 取客户端 IP，用于限流与审计（14.4）。
 * 只信任 Cloudflare 注入的 cf-connecting-ip。x-forwarded-for 可由客户端任意伪造，不作为回退。
 * 前提：源站只接受 Cloudflare Tunnel 的来源（见 docs/DEPLOY.md）；否则该头同样可被伪造。
 * 本地开发没有 Cloudflare 时全部请求归为 "unknown"，限流按同一桶计算，仅影响开发调试。
 */
export function clientIpFromHeaders(get: (name: string) => string | null): string {
  const ip = get("cf-connecting-ip")?.trim();
  return ip ? ip : "unknown";
}
