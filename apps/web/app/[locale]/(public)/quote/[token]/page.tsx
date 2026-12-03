import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/site/PageHero";
import { Badge } from "@/components/ui/Badge";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { formatDate, formatMoney, formatNumber } from "@/lib/i18n/format";
import { toLocal } from "@/lib/pricing/fx";
import { isSupabaseConfigured } from "@/lib/env.public";
import type { Locale } from "@/lib/i18n/config";
import { FxAttribution } from "@/components/ui/FxAttribution";
import { OrderFromQuote } from "./OrderFromQuote";

type QuoteView = {
  quote_no: string; status: string; valid_until: string | null; total_usd: number; country_code: string | null; note: string | null; created_at: string;
  currency: string | null; fx_usd_to_local: number | null; tax_label: string | null; tax_rate: number | null;
  items: { sku_id: string; sku_code: string; product_name: unknown; color: unknown; unit: string | null; image: string | null; qty: number; unit_price_usd: number; line_total_usd: number }[];
};

export const metadata: Metadata = { robots: { index: false, follow: false } };

// 客户在线查看报价（12.6）：凭链接中的随机令牌读取，不需要登录；“按此报价下单”把明细放进购物车后结算
export default async function Page({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  if (!/^[0-9a-f]{48}$/.test(token) || !isSupabaseConfigured()) notFound();
  const t = await getTranslations("quotePage");
  const tsite = await getTranslations("site");
  const db = await createClient();
  const { data } = await db.rpc("fn_quote_by_token", { p_token: token });
  const q = data as unknown as QuoteView | null;
  if (!q) notFound();
  const open = q.status === "sent";
  // 本币：报价生成时锁定的币种与汇率（0023）；旧报价没有汇率时只显示 USD
  const cur = q.currency && q.currency !== "USD" && Number(q.fx_usd_to_local) > 0 ? q.currency : null;
  const fx = Number(q.fx_usd_to_local ?? 0);
  const money = (usd: number) => (
    cur ? (
      <span className="flex flex-col items-end">
        <span>{formatMoney(toLocal(usd, cur, fx), cur, l)}</span>
        <span className="text-xs text-gray-500">{formatMoney(usd, "USD", l)}</span>
      </span>
    ) : formatMoney(usd, "USD", l)
  );
  const taxRate = Number(q.tax_rate ?? 0);
  const totalUsd = Number(q.total_usd);
  const taxUsd = Math.round(totalUsd * taxRate * 100) / 100;

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs crumbs={[{ href: "/", label: tsite("nav.home") }, { label: t("title", { no: q.quote_no }) }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-medium">{t("title", { no: q.quote_no })}</h1>
        <Badge tone={q.status === "accepted" ? "done" : open ? "active" : "todo"}>{t(`status.${q.status}`)}</Badge>
      </div>
      <p className="text-sm text-gray-700">
        {t("issued", { date: formatDate(q.created_at, l) })}{q.valid_until ? ` · ${t("validUntil", { date: formatDate(q.valid_until, l) })}` : ""}
      </p>
      {q.note && <p className="border-l-2 border-accent-deep pl-3 text-sm">{q.note}</p>}

      <div className="overflow-x-auto border border-gray-200">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr><th className="p-3 font-normal">{t("product")}</th><th className="p-3 text-right font-normal">{t("unitPrice")}</th><th className="p-3 text-right font-normal">{t("qty")}</th><th className="p-3 text-right font-normal">{t("lineTotal")}</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {q.items.map((it) => (
              <tr key={it.sku_id}>
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 公开产品图 */}
                    {it.image ? <img src={it.image} alt="" className="h-12 w-12 object-cover" /> : <span className="h-12 w-12 bg-sand" />}
                    <span className="flex flex-col"><span>{pick(asI18n(it.product_name), l)}</span><span className="text-xs text-gray-500">{it.sku_code}{pick(asI18n(it.color), l) ? ` · ${pick(asI18n(it.color), l)}` : ""}</span></span>
                  </div>
                </td>
                <td className="p-3 text-right tabular-nums">{money(Number(it.unit_price_usd))}</td>
                <td className="p-3 text-right tabular-nums">{formatNumber(Number(it.qty), l)} {it.unit ?? ""}</td>
                <td className="p-3 text-right tabular-nums">{money(Number(it.line_total_usd))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-ink"><td className="p-3 font-medium" colSpan={3}>{t("total")}</td><td className="p-3 text-right font-medium tabular-nums">{money(totalUsd)}</td></tr>
            {taxUsd > 0 && (<>
              <tr><td className="p-3 text-gray-700" colSpan={3}>{t("taxEstimate", { label: q.tax_label ?? "Tax", rate: Math.round(taxRate * 10000) / 100 })}</td><td className="p-3 text-right tabular-nums">{money(taxUsd)}</td></tr>
              <tr><td className="p-3 font-medium" colSpan={3}>{t("totalWithTax")}</td><td className="p-3 text-right font-medium tabular-nums">{money(Math.round((totalUsd + taxUsd) * 100) / 100)}</td></tr>
            </>)}
          </tfoot>
        </table>
      </div>
      {cur && <p className="text-xs text-gray-700">{t("fxLocked", { rate: formatNumber(fx, l, 4), currency: cur, date: formatDate(q.created_at, l) })} <FxAttribution /></p>}
      <p className="text-xs text-gray-500">{t("taxNote")}</p>
      {open ? <OrderFromQuote token={token} items={q.items.map((i) => ({ sku_id: i.sku_id, qty: Number(i.qty) }))} /> : <p className="text-sm">{t(`closed.${q.status}`)}</p>}
    </div>
  );
}
