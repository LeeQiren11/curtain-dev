/**
 * 每日汇率（2026-12-03 负责人新增：客户按本国货币看价与付款，后台以 USD 为标准）。
 *
 * 数据源（都免费、不需要注册密钥）：
 *   1. ExchangeRate-API 开放接口 https://open.er-api.com/v6/latest/USD（每天更新一次，需注明来源）
 *   2. 备用：fawazahmed0/exchange-api（jsDelivr CDN，每天更新）
 * 取到的汇率交给数据库 fn_fx_record_rates 写入：只写已开放国家的币种（不含 USD、CNY），
 * 距上一条不足 20 小时跳过；与 72 小时内的自动汇率相差超过 15% 拒收（0024）。CNY 不自动更新（它决定 SKU 的 USD 售价）。
 *
 * 汇率含义统一为“1 USD = 多少本币”，与 fx_rates.rate、orders.fx_usd_to_local 一致。
 */

export type FxRates = Record<string, number>;
export type FxFetchResult = { ok: true; source: string; rates: FxRates } | { ok: false; error: string };

type FxSource = { name: string; url: string; parse: (json: unknown) => FxRates | null };

/** 只保留形如 ABC 的币种和有限正数 */
function clean(raw: Record<string, unknown>, upper: boolean): FxRates {
  const out: FxRates = {};
  for (const [k, v] of Object.entries(raw)) {
    const code = upper ? k.toUpperCase() : k;
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const n = typeof v === "number" ? v : NaN;
    if (Number.isFinite(n) && n > 0) out[code] = n;
  }
  return out;
}

/** 解析 open.er-api.com：{ result: "success", base_code: "USD", rates: { VND: 26000, ... } } */
export function parseErApi(json: unknown): FxRates | null {
  if (!json || typeof json !== "object") return null;
  const j = json as { result?: unknown; base_code?: unknown; rates?: unknown };
  if (j.result !== "success" || j.base_code !== "USD" || !j.rates || typeof j.rates !== "object") return null;
  const r = clean(j.rates as Record<string, unknown>, false);
  return Object.keys(r).length ? r : null;
}

/** 解析 fawazahmed0：{ date: "2026-12-03", usd: { vnd: 26000, ... } } */
export function parseFawaz(json: unknown): FxRates | null {
  if (!json || typeof json !== "object") return null;
  const usd = (json as { usd?: unknown }).usd;
  if (!usd || typeof usd !== "object") return null;
  const r = clean(usd as Record<string, unknown>, true);
  return Object.keys(r).length ? r : null;
}

export const FX_SOURCES: FxSource[] = [
  { name: "open.er-api.com", url: "https://open.er-api.com/v6/latest/USD", parse: parseErApi },
  { name: "fawazahmed0/exchange-api", url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json", parse: parseFawaz },
];

/** 依次尝试各数据源，第一个成功的为准；只返回 wanted 中的币种（全部缺失视为失败） */
export async function fetchUsdRates(wanted: string[], fetcher: typeof fetch = fetch): Promise<FxFetchResult> {
  const errors: string[] = [];
  for (const src of FX_SOURCES) {
    try {
      const res = await fetcher(src.url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) { errors.push(`${src.name}:${res.status}`); continue; }
      const all = src.parse(await res.json());
      if (!all) { errors.push(`${src.name}:bad_format`); continue; }
      const rates: FxRates = {};
      for (const c of wanted) if (all[c]) rates[c] = all[c];
      if (Object.keys(rates).length === 0) { errors.push(`${src.name}:no_wanted`); continue; }
      return { ok: true, source: src.name, rates };
    } catch (e) {
      errors.push(`${src.name}:${e instanceof Error ? e.name : "error"}`);
    }
  }
  return { ok: false, error: errors.join(",") || "no_source" };
}

/** 本币金额：与数据库同一口径 round(USD × 汇率, 2)；USD 不换算 */
export function toLocal(usd: number, currency: string, fx: number): number {
  if (currency === "USD") return usd;
  return Math.round(usd * fx * 100) / 100;
}
