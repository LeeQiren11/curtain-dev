/**
 * Cloudflare Worker 入口：沿用 OpenNext 生成的 fetch 处理，并增加定时任务（wrangler.jsonc 的 triggers.crons）。
 * 定时任务在 Worker 内部直接调用 /api/cron/*，不经过公网。
 * 鉴权令牌 = HMAC-SHA256(SUPABASE_SERVICE_ROLE_KEY, "cron:v1:<UTC 小时>")，与 lib/security/http.ts 的 isCronAuthorized 一致；
 * 设置了 CRON_SECRET 时优先用它。
 */
import { default as handler } from "./.open-next/worker.js";

type Env = { CRON_SECRET?: string; SUPABASE_SERVICE_ROLE_KEY?: string; APP_BASE_URL?: string };

async function hourToken(key: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`cron:v1:${new Date().toISOString().slice(0, 13)}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}
type Ctx = { waitUntil(p: Promise<unknown>): void; passThroughOnException(): void };

// GPS 同步（/api/cron/gps-sync）等接入真实 GPS 供应商（T21）后再加入：mock 供应商会生成模拟轨迹，不能在正式站运行
// fx-rates：每日汇率（0023），数据库保证约 20 小时才写一条
const CRON_PATHS = ["/api/cron/payment-reminders", "/api/cron/fx-rates"];

export default {
  fetch: handler.fetch,
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    const token = env.CRON_SECRET || (env.SUPABASE_SERVICE_ROLE_KEY ? await hourToken(env.SUPABASE_SERVICE_ROLE_KEY) : "");
    if (!token) {
      console.warn("[cron] no CRON_SECRET or SUPABASE_SERVICE_ROLE_KEY, skipped");
      return;
    }
    const base = env.APP_BASE_URL || "https://velunofabrics.com";
    for (const path of CRON_PATHS) {
      try {
        const res: Response = await handler.fetch(
          new Request(`${base}${path}`, { headers: { authorization: `Bearer ${token}` } }),
          env,
          ctx,
        );
        console.log(`[cron] ${path} ${res.status} ${(await res.text()).slice(0, 200)}`);
      } catch (e) {
        console.error(`[cron] ${path} failed`, e instanceof Error ? e.message : e);
      }
    }
  },
};
