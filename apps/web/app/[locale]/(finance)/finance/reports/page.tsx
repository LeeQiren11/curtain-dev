import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Section, Stat, TableWrap, inputCls } from "@/components/ops/ui";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import { formatMoney, formatNumber } from "@/lib/i18n/format";
import { reportRange, type FinReport } from "@/lib/finance/report";
import type { Locale } from "@/lib/i18n/config";

// 报表（11.4、15.3 第三期，2026-12-03 负责人要求完成）：按国家、工厂、月份的收款与毛利，以及客服绩效（12.6）
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ from?: string; to?: string; preset?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("reports");
  const tb = await getTranslations("backoffice");
  const tc = await getTranslations("contact");
  const range = reportRange(sp, new Date());
  const db = await createClient();
  const res = await callRpc<FinReport>(db, "fn_fin_report", { p_from: range.from, p_to: range.to });
  const usd = (n: number | string | null | undefined) => formatMoney(Number(n ?? 0), "USD", l);
  const pct = (m: number, s: number) => (s > 0 ? `${formatNumber((m / s) * 100, l, 1)}%` : "—");
  const country = (c: string) => (tc.has(`countries.${c}`) ? tc(`countries.${c}`) : c);

  const presets = ["month", "quarter", "year"] as const;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("title") }]} title={t("title")} meta={t("intro")} />

      <form className="flex flex-wrap items-end gap-3" method="get">
        <Field label={t("from")}><input type="date" name="from" defaultValue={range.from} className={inputCls} /></Field>
        <Field label={t("to")}><input type="date" name="to" defaultValue={range.to} className={inputCls} /></Field>
        <button type="submit" className="min-h-touch bg-ink px-5 text-sm text-paper">{t("apply")}</button>
        <div className="flex gap-3 text-sm">
          {presets.map((p) => (
            <Link key={p} href={`/finance/reports?preset=${p}`} className={`underline-offset-4 hover:underline ${range.preset === p ? "font-medium" : "text-gray-500"}`}>{t(`presets.${p}`)}</Link>
          ))}
        </div>
      </form>

      {!res.ok ? <EmptyState title={t("loadFailed")} /> : (() => {
        const r = res.data;
        const max = Math.max(1, ...r.by_month.map((m) => Number(m.sales_usd)));
        return (
          <>
            <div className="grid gap-3 tablet:grid-cols-4">
              <Stat label={t("orders")} value={formatNumber(r.totals.orders, l, 0)} />
              <Stat label={t("sales")} value={usd(r.totals.sales_usd)} />
              <Stat label={t("collected")} value={usd(r.totals.collected_usd)} />
              <Stat label={t("margin")} value={usd(r.totals.margin_usd)} hint={`${t("marginRate")} ${pct(Number(r.totals.margin_usd), Number(r.totals.sales_usd))}`} />
            </div>
            <p className="text-xs text-gray-500">{t("method", { rate: r.cny_rate ? formatNumber(Number(r.cny_rate), l, 4) : "—" })}</p>

            <Section title={t("byMonth")}>
              {r.by_month.length === 0 ? <p className="text-sm text-gray-500">{t("empty")}</p> : (
                <TableWrap>
                  <table className="w-full min-w-[680px] text-sm">
                    <thead className="bg-gray-50 text-left text-gray-500">
                      <tr><th className="p-3 font-normal">{t("month")}</th><th className="p-3 font-normal">{t("orders")}</th><th className="w-1/3 p-3 font-normal">{t("sales")}</th>
                        <th className="p-3 text-right font-normal">{t("collected")}</th><th className="p-3 text-right font-normal">{t("cost")}</th><th className="p-3 text-right font-normal">{t("margin")}</th></tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {r.by_month.map((m) => (
                        <tr key={m.month}>
                          <td className="p-3 tabular-nums">{m.month}</td>
                          <td className="p-3 tabular-nums">{m.orders}</td>
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <span aria-hidden className="h-2 bg-accent-deep" style={{ width: `${(Number(m.sales_usd) / max) * 100}%`, minWidth: Number(m.sales_usd) > 0 ? 2 : 0 }} />
                              <span className="tabular-nums">{usd(m.sales_usd)}</span>
                            </div>
                          </td>
                          <td className="p-3 text-right tabular-nums">{usd(m.collected_usd)}</td>
                          <td className="p-3 text-right tabular-nums">{usd(m.cost_usd)}</td>
                          <td className="p-3 text-right tabular-nums">{usd(m.margin_usd)} <span className="text-xs text-gray-500">{pct(Number(m.margin_usd), Number(m.sales_usd))}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Section>

            <Section title={t("byCountry")}>
              {r.by_country.length === 0 ? <p className="text-sm text-gray-500">{t("empty")}</p> : (
                <TableWrap>
                  <table className="w-full min-w-[600px] text-sm">
                    <thead className="bg-gray-50 text-left text-gray-500">
                      <tr><th className="p-3 font-normal">{t("country")}</th><th className="p-3 font-normal">{t("orders")}</th><th className="p-3 text-right font-normal">{t("sales")}</th>
                        <th className="p-3 text-right font-normal">{t("collected")}</th><th className="p-3 text-right font-normal">{t("margin")}</th></tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {r.by_country.map((c) => (
                        <tr key={c.country}>
                          <td className="p-3">{country(c.country)}</td>
                          <td className="p-3 tabular-nums">{c.orders}</td>
                          <td className="p-3 text-right tabular-nums">{usd(c.sales_usd)}</td>
                          <td className="p-3 text-right tabular-nums">{usd(c.collected_usd)}</td>
                          <td className="p-3 text-right tabular-nums">{usd(c.margin_usd)} <span className="text-xs text-gray-500">{pct(Number(c.margin_usd), Number(c.sales_usd))}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Section>

            <Section title={t("byFactory")}>
              {r.by_factory.length === 0 ? <p className="text-sm text-gray-500">{t("empty")}</p> : (
                <TableWrap>
                  <table className="w-full min-w-[720px] text-sm">
                    <thead className="bg-gray-50 text-left text-gray-500">
                      <tr><th className="p-3 font-normal">{t("factory")}</th><th className="p-3 font-normal">{t("orders")}</th><th className="p-3 text-right font-normal">{t("sales")}</th>
                        <th className="p-3 text-right font-normal">{t("costCny")}</th><th className="p-3 text-right font-normal">{t("margin")}</th>
                        <th className="p-3 text-right font-normal">{t("payable")}</th><th className="p-3 text-right font-normal">{t("paid")}</th></tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {r.by_factory.map((f) => (
                        <tr key={f.factory}>
                          <td className="p-3">{f.factory}</td>
                          <td className="p-3 tabular-nums">{f.orders}</td>
                          <td className="p-3 text-right tabular-nums">{usd(f.sales_usd)}</td>
                          <td className="p-3 text-right tabular-nums">{formatMoney(Number(f.cost_cny), "CNY", l)}</td>
                          <td className="p-3 text-right tabular-nums">{usd(f.margin_usd)}</td>
                          <td className="p-3 text-right tabular-nums">{formatMoney(Number(f.payable_cny), "CNY", l)}</td>
                          <td className="p-3 text-right tabular-nums">{formatMoney(Number(f.paid_cny), "CNY", l)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Section>

            <Section title={t("csTitle")} aside={t("csHint")}>
              {r.cs.length === 0 ? <p className="text-sm text-gray-500">{t("empty")}</p> : (
                <TableWrap>
                  <table className="w-full min-w-[720px] text-sm">
                    <thead className="bg-gray-50 text-left text-gray-500">
                      <tr><th className="p-3 font-normal">{t("agent")}</th><th className="p-3 text-right font-normal">{t("conversations")}</th>
                        <th className="p-3 text-right font-normal">{t("firstReply")}</th><th className="p-3 text-right font-normal">{t("reviewed")}</th>
                        <th className="p-3 text-right font-normal">{t("assisted")}</th><th className="p-3 text-right font-normal">{t("quotes")}</th><th className="p-3 text-right font-normal">{t("won")}</th></tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {r.cs.map((a, i) => (
                        <tr key={`${a.name}-${i}`}>
                          <td className="p-3">{a.name}</td>
                          <td className="p-3 text-right tabular-nums">{a.conversations}</td>
                          <td className="p-3 text-right tabular-nums">{a.avg_first_reply_min === null ? "—" : t("minutes", { n: formatNumber(Number(a.avg_first_reply_min), l, 1) })}</td>
                          <td className="p-3 text-right tabular-nums">{a.reviewed_orders}</td>
                          <td className="p-3 text-right tabular-nums">{a.assisted_orders}</td>
                          <td className="p-3 text-right tabular-nums">{a.quotes}</td>
                          <td className="p-3 text-right tabular-nums">{a.won_orders}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Section>
          </>
        );
      })()}
    </div>
  );
}
