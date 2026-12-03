import { NextResponse } from "next/server";
import { isCronAuthorized, unauthorized } from "@/lib/security/http";
import { callRpc } from "@/lib/rpc";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchUsdRates } from "@/lib/pricing/fx";

/**
 * 每日汇率（0023）。Cloudflare Worker 每 30 分钟调用一次（cloudflare-worker.ts），
 * 数据库 fn_fx_record_rates 保证每个币种约 20 小时才写一条，所以实际每天更新一次；
 * 上一次失败（数据源不可用）时下一个 30 分钟会自动重试。
 * 只更新已开放国家的客户币种（VND、IDR、THB、MYR…），CNY 仍由管理员在“定价”页手填。
 */
export const dynamic = "force-dynamic";

const STALE_HOURS = 20;

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return unauthorized();
  const admin = createAdminClient();

  const { data: countries, error } = await admin.from("countries").select("currency").eq("enabled", true);
  if (error) return NextResponse.json({ ok: false, error: "countries_unavailable" }, { status: 500 });
  const wanted = [...new Set((countries ?? []).map((c) => c.currency).filter((c) => c && c !== "USD" && c !== "CNY"))];
  if (wanted.length === 0) return NextResponse.json({ ok: true, skipped: "no_currency" });

  // 都还新鲜就不请求外部数据源
  const cutoff = new Date(Date.now() - STALE_HOURS * 3_600_000).toISOString();
  const { data: fresh } = await admin.from("fx_rates").select("quote").in("quote", wanted).gt("effective_at", cutoff);
  const freshSet = new Set((fresh ?? []).map((r) => r.quote));
  if (wanted.every((c) => freshSet.has(c))) return NextResponse.json({ ok: true, skipped: "fresh" });

  const fetched = await fetchUsdRates(wanted);
  if (!fetched.ok) return NextResponse.json({ ok: false, error: fetched.error }, { status: 502 });

  const res = await callRpc<{ inserted: string[]; skipped: string[]; rejected: string[] }>(admin, "fn_fx_record_rates", {
    p_rates: fetched.rates, p_source: fetched.source, p_min_hours: STALE_HOURS,
  });
  if (!res.ok) return NextResponse.json({ ok: false, error: res.code }, { status: 500 });
  return NextResponse.json({ ok: true, source: fetched.source, ...res.data });
}
export const POST = GET;
