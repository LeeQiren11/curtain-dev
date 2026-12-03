/** 报表（第三期）：fn_fin_report 的返回结构与日期范围解析。纯函数，便于单测。 */
type Money = number | string;
export type ReportRow = { orders: number; sales_usd: Money; collected_usd: Money; cost_usd: Money; margin_usd: Money };
export type FinReport = {
  cny_rate: Money | null;
  totals: ReportRow;
  by_country: (ReportRow & { country: string })[];
  by_month: (ReportRow & { month: string })[];
  by_factory: { factory: string; orders: number; sales_usd: Money; cost_cny: Money; cost_usd: Money; margin_usd: Money; payable_cny: Money; paid_cny: Money }[];
  cs: { name: string; role: string; conversations: number; avg_first_reply_min: Money | null; reviewed_orders: number; assisted_orders: number; won_orders: number; quotes: number }[];
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * 解析报表日期范围：预设（本月/近三个月/今年）或自定义 from/to；默认今年至今。
 * 非法日期、倒序、跨度超过 800 天都回退到默认，避免数据库报错。
 */
export function reportRange(sp: { from?: string; to?: string; preset?: string }, now: Date): { from: string; to: string; preset: string | null } {
  const today = iso(now);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (sp.preset === "month") return { from: iso(new Date(Date.UTC(y, m, 1))), to: today, preset: "month" };
  if (sp.preset === "quarter") return { from: iso(new Date(Date.UTC(y, m - 2, 1))), to: today, preset: "quarter" };
  const yearStart = iso(new Date(Date.UTC(y, 0, 1)));
  if (sp.from && sp.to && DAY.test(sp.from) && DAY.test(sp.to)) {
    const a = Date.parse(sp.from);
    const b = Date.parse(sp.to);
    if (Number.isFinite(a) && Number.isFinite(b) && a <= b && (b - a) / 86_400_000 <= 800) return { from: sp.from, to: sp.to, preset: null };
  }
  return { from: yearStart, to: today, preset: "year" };
}
