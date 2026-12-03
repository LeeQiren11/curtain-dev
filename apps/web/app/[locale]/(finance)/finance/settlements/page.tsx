import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Section, Stat, TableWrap, inputCls } from "@/components/ops/ui";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { markSettlementsPaidAction } from "@/lib/ops/actions";
import type { Locale } from "@/lib/i18n/config";

type Row = {
  id: string; status: string; amount_cny: number; paid_amount_cny: number | null; paid_at: string | null; paid_ref: string | null; paid_note: string | null;
  created_at: string; factory_id: string; factory_code: string; factory_name: unknown; ref_no: string; received_at: string | null;
};

const TABS = ["payable", "paid", "all"] as const;

// 工厂结算（11.4）：验收合格自动生成的应付记录（T13 只读）；对账与付款登记（T23，第二期，2026-12-03 负责人要求提前完成）
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string; factory?: string }>;
}) {
  const { locale } = await params;
  const { tab: tabRaw, factory } = await searchParams;
  const tab = (TABS as readonly string[]).includes(tabRaw ?? "") ? (tabRaw as (typeof TABS)[number]) : "payable";
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("settlements");
  const tb = await getTranslations("backoffice");
  const db = await createClient();

  let q = db.from("v_fin_settlements")
    .select("id, status, amount_cny, paid_amount_cny, paid_at, paid_ref, paid_note, created_at, factory_id, factory_code, factory_name, ref_no, received_at")
    .order("created_at", { ascending: false }).limit(500);
  if (tab !== "all") q = q.eq("status", tab);
  if (factory) q = q.eq("factory_code", factory);
  const [{ data, error }, { data: summary }] = await Promise.all([
    q,
    db.from("v_fin_settlements").select("factory_code, factory_name, status, amount_cny, paid_amount_cny").limit(5000),
  ]);
  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  // 按工厂汇总：应付未付 / 已付
  const byFactory = new Map<string, { name: unknown; payable: number; paid: number; count: number }>();
  for (const r of (summary ?? []) as unknown as Row[]) {
    const g = byFactory.get(r.factory_code) ?? { name: r.factory_name, payable: 0, paid: 0, count: 0 };
    if (r.status === "payable") { g.payable += Number(r.amount_cny); g.count += 1; }
    else g.paid += Number(r.paid_amount_cny ?? r.amount_cny);
    byFactory.set(r.factory_code, g);
  }
  const totalPayable = [...byFactory.values()].reduce((a, g) => a + g.payable, 0);
  const totalPaid = [...byFactory.values()].reduce((a, g) => a + g.paid, 0);
  const cny = (n: number) => formatMoney(n, "CNY", l);
  const href = (p: { tab?: string; factory?: string | null }) => {
    const qs = new URLSearchParams();
    const tt = p.tab ?? tab;
    if (tt !== "payable") qs.set("tab", tt);
    const ff = p.factory === undefined ? factory : p.factory;
    if (ff) qs.set("factory", ff);
    const s = qs.toString();
    return `/finance/settlements${s ? `?${s}` : ""}`;
  };
  const today = new Date().toISOString().slice(0, 10);
  const table = (
      <TableWrap>
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr>
              <th className="w-10 p-3 font-normal"><span className="sr-only">{t("select")}</span></th>
              <th className="p-3 font-normal">{t("refNo")}</th><th className="p-3 font-normal">{t("factory")}</th>
              <th className="p-3 font-normal">{t("receivedAt")}</th><th className="p-3 text-right font-normal">{t("amount")}</th>
              <th className="p-3 font-normal">{t("status")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="p-3">{r.status === "payable" && <input type="checkbox" name="settlementId" value={r.id} aria-label={r.ref_no} />}</td>
                <td className="p-3 tabular-nums">{r.ref_no}</td>
                <td className="p-3">{r.factory_code}</td>
                <td className="p-3">{r.received_at ? formatDate(r.received_at, l) : formatDate(r.created_at, l)}</td>
                <td className="p-3 text-right tabular-nums">{cny(Number(r.amount_cny))}
                  {r.paid_amount_cny !== null && Number(r.paid_amount_cny) !== Number(r.amount_cny) && <span className="block text-xs text-gray-500">{t("actuallyPaid")} {cny(Number(r.paid_amount_cny))}</span>}
                </td>
                <td className="p-3">
                  <Badge tone={r.status === "paid" ? "done" : "active"}>{t(`statuses.${r.status}`)}</Badge>
                  {r.status === "paid" && (
                    <span className="block text-xs text-gray-500">{r.paid_at ? formatDate(r.paid_at, l) : ""} · {r.paid_ref}{r.paid_note ? ` · ${r.paid_note}` : ""}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("title") }]} title={t("title")} meta={t("intro")} />

      <div className="grid gap-3 tablet:grid-cols-3">
        <Stat label={t("totalPayable")} value={cny(totalPayable)} hint={t("records", { n: [...byFactory.values()].reduce((a, g) => a + g.count, 0) })} />
        <Stat label={t("totalPaid")} value={cny(totalPaid)} />
        <Stat label={t("factories")} value={byFactory.size} />
      </div>

      {byFactory.size > 0 && (
        <Section title={t("byFactory")}>
          <TableWrap>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr><th className="p-3 font-normal">{t("factory")}</th><th className="p-3 text-right font-normal">{t("payable")}</th><th className="p-3 text-right font-normal">{t("paid")}</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {[...byFactory.entries()].sort().map(([code, g]) => (
                  <tr key={code}>
                    <td className="p-3"><Link href={href({ factory: code })} className="underline-offset-4 hover:underline">{code}</Link> <span className="text-gray-500">{pick(asI18n(g.name), l)}</span></td>
                    <td className="p-3 text-right tabular-nums">{cny(g.payable)}</td>
                    <td className="p-3 text-right tabular-nums">{cny(g.paid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Section>
      )}

      <Section title={t("records", { n: rows.length })} aside={factory ? <Link href={href({ factory: null })} className="underline">{t("clearFactory", { code: factory })}</Link> : undefined}>
        <nav className="flex gap-4 border-b border-gray-100 text-sm">
          {TABS.map((k) => (
            <Link key={k} href={href({ tab: k })} className={`min-h-touch border-b-2 pt-2 ${tab === k ? "border-ink" : "border-transparent text-gray-500"}`}>{t(`tabs.${k}`)}</Link>
          ))}
        </nav>
        {rows.length === 0 ? <p className="text-sm text-gray-500">{t("empty")}</p> : tab === "paid" ? table : (
          <AdminForm action={markSettlementsPaidAction} submitLabel={t("markPaid")} confirmText={t("markPaidConfirm")}>
            {table}
            {(
              <div className="grid gap-3 border border-gray-100 bg-sand p-4 tablet:grid-cols-4">
                <p className="text-sm text-gray-700 tablet:col-span-4">{t("payHint")}</p>
                <Field label={t("paidAt")}><input type="date" name="paidAt" required max={today} defaultValue={today} className={inputCls} /></Field>
                <Field label={t("paidRef")}><input name="paidRef" required maxLength={120} className={inputCls} /></Field>
                <Field label={t("amountOptional")}><input name="amountCny" inputMode="decimal" pattern="\d+(\.\d{1,2})?" className={inputCls} /></Field>
                <Field label={t("note")}><input name="note" maxLength={300} className={inputCls} /></Field>
              </div>
            )}
          </AdminForm>
        )}
      </Section>
    </div>
  );
}
