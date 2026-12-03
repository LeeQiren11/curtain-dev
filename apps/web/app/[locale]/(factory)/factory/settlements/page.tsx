import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Stat, TableWrap } from "@/components/ops/ui";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";

type Row = {
  id: string; status: string; amount_cny: number; paid_amount_cny: number | null; paid_at: string | null; paid_ref: string | null; created_at: string;
  sub_orders: { id: string; ref_no: string } | null;
};

// 工厂对账（11.4、T23）：本厂的应付与已付记录（RLS 只返回本厂），金额为出厂价 × 验收合格数量
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("factorySettlements");
  const ts = await getTranslations("settlements");
  const tpg = await getTranslations("page");
  const db = await createClient();
  const { data, error } = await db
    .from("settlements")
    .select("id, status, amount_cny, paid_amount_cny, paid_at, paid_ref, created_at, sub_orders(id, ref_no)")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return <EmptyState title={ts("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];
  const cny = (n: number) => formatMoney(n, "CNY", l);
  const payable = rows.filter((r) => r.status === "payable").reduce((a, r) => a + Number(r.amount_cny), 0);
  const paid = rows.filter((r) => r.status === "paid").reduce((a, r) => a + Number(r.paid_amount_cny ?? r.amount_cny), 0);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader crumbs={[{ href: "/factory/dispatches", label: tpg("factoryDispatches") }, { label: t("title") }]} title={t("title")} meta={t("intro")} />
      <div className="grid gap-3 tablet:grid-cols-2">
        <Stat label={ts("totalPayable")} value={cny(payable)} />
        <Stat label={ts("totalPaid")} value={cny(paid)} />
      </div>
      {rows.length === 0 ? <p className="text-sm text-gray-500">{ts("empty")}</p> : (
        <TableWrap>
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-gray-50 text-left text-gray-500">
              <tr><th className="p-3 font-normal">{ts("refNo")}</th><th className="p-3 font-normal">{t("createdAt")}</th>
                <th className="p-3 text-right font-normal">{ts("amount")}</th><th className="p-3 font-normal">{ts("status")}</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 tabular-nums">{r.sub_orders ? <Link href={`/factory/dispatches/${r.sub_orders.id}`} className="underline-offset-4 hover:underline">{r.sub_orders.ref_no}</Link> : "—"}</td>
                  <td className="p-3">{formatDate(r.created_at, l)}</td>
                  <td className="p-3 text-right tabular-nums">{cny(Number(r.amount_cny))}
                    {r.paid_amount_cny !== null && Number(r.paid_amount_cny) !== Number(r.amount_cny) && <span className="block text-xs text-gray-500">{ts("actuallyPaid")} {cny(Number(r.paid_amount_cny))}</span>}
                  </td>
                  <td className="p-3">
                    <Badge tone={r.status === "paid" ? "done" : "active"}>{ts(`statuses.${r.status}`)}</Badge>
                    {r.status === "paid" && <span className="block text-xs text-gray-500">{r.paid_at ? formatDate(r.paid_at, l) : ""}{r.paid_ref ? ` · ${r.paid_ref}` : ""}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
