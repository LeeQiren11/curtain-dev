import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { Badge } from "@/components/ui/Badge";
import { QuoteBuilder } from "@/components/cs/QuoteBuilder";
import { Section, TableWrap } from "@/components/ops/ui";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadCsToolData } from "@/lib/cs/tools-data";
import { cancelQuoteAction } from "@/lib/cs/quote-actions";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { toLocal } from "@/lib/pricing/fx";
import type { Locale } from "@/lib/i18n/config";

type Q = { id: string; quote_no: string; status: string; total_usd: number; valid_until: string | null; share_token: string; country_code: string | null; currency: string | null; fx_usd_to_local: number | null; created_at: string; note: string | null; profiles: { full_name: string | null; company: string | null } | null };

// 报价单（11.5、12.6）：为客户生成报价，客户凭链接在线查看并一键下单；单价取数据库售价，客服不能改价
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string }> }) {
  const { locale } = await params;
  const { customer } = await searchParams;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("csTools");
  const tb = await getTranslations("backoffice");
  const data = await loadCsToolData(customer);
  const db = await createClient();
  const cols = "id, quote_no, status, total_usd, valid_until, share_token, country_code, created_at, note, profiles!quotes_customer_id_fkey(full_name, company)";
  const withFx = await db.from("quotes").select(`${cols}, currency, fx_usd_to_local`).order("created_at", { ascending: false }).limit(100);
  // 0023 迁移执行前没有 currency / fx_usd_to_local 列：退回只显示 USD
  const rows = withFx.error
    ? (await db.from("quotes").select(cols).order("created_at", { ascending: false }).limit(100)).data
    : withFx.data;
  const quotes = (rows ?? []) as unknown as Q[];
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("quotesTitle") }]} title={t("quotesTitle")} meta={t("quotesIntro")} />
      <QuoteBuilder skus={data.skus} countries={data.countries} initialCustomer={data.customer} />
      <Section title={t("recentQuotes")}>
        {quotes.length === 0 ? <p className="text-sm text-gray-500">{t("noQuotes")}</p> : (
          <TableWrap>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr><th className="p-3 font-normal">{t("quoteNo")}</th><th className="p-3 font-normal">{t("customer")}</th><th className="p-3 text-right font-normal">{t("total")}</th>
                  <th className="p-3 font-normal">{t("validUntil")}</th><th className="p-3 font-normal">{t("status")}</th><th className="p-3" /></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {quotes.map((q) => {
                  const status = q.status === "sent" && q.valid_until && q.valid_until < today ? "expired" : q.status;
                  return (
                    <tr key={q.id}>
                      <td className="p-3 tabular-nums">{q.quote_no}<span className="block text-xs text-gray-500">{formatDate(q.created_at, l)} · {q.country_code}</span></td>
                      <td className="p-3">{q.profiles?.full_name || q.profiles?.company || t("noCustomerYet")}</td>
                      <td className="p-3 text-right tabular-nums">
                        {q.currency && q.currency !== "USD" && Number(q.fx_usd_to_local) > 0 ? (<>
                          {formatMoney(toLocal(Number(q.total_usd), q.currency, Number(q.fx_usd_to_local)), q.currency, l)}
                          <span className="block text-xs text-gray-500">{formatMoney(Number(q.total_usd), "USD", l)}</span>
                        </>) : formatMoney(Number(q.total_usd), "USD", l)}
                      </td>
                      <td className="p-3">{q.valid_until ? formatDate(q.valid_until, l) : "—"}</td>
                      <td className="p-3"><Badge tone={status === "accepted" ? "done" : status === "sent" ? "active" : "todo"}>{t(`quoteStatus.${status}`)}</Badge></td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <Link href={`/quote/${q.share_token}`} target="_blank" className="text-xs underline">{t("openLink")}</Link>
                          {status === "sent" && (
                            <AdminForm action={cancelQuoteAction} submitLabel={t("cancelQuote")} danger confirmText={t("cancelConfirm")}>
                              <input type="hidden" name="quoteId" value={q.id} />
                            </AdminForm>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Section>
    </div>
  );
}
