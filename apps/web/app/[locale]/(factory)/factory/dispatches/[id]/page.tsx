import { notFound } from "next/navigation";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { DispatchActions } from "@/components/factory/DispatchActions";
import { Link } from "@/lib/i18n/navigation";

type Item = { qty: number; factory_price_cny: number; skus: { sku_code: string; unit: string } | null };
type Row = {
  id: string;
  ref_no: string;
  status: string;
  due_date: string | null;
  expected_arrival_date: string | null;
  domestic_carrier: string | null;
  domestic_tracking_no: string | null;
  sub_order_items: Item[] | null;
};

const TONE: Record<string, "done" | "active" | "todo" | "alert"> = {
  dispatched: "alert",
  accepted: "active",
  in_production: "active",
  shipped_to_warehouse: "done",
  received: "done",
  qc_failed: "alert",
  ready_for_batch: "done",
  batched: "done",
  closed: "todo",
};

/**
 * 备货单详情（T12）。工厂在这里接单、开始生产、填写发往仓库的物流信息。
 *
 * 刻意不显示客户信息与售价：工厂只应知道"做什么、做多少、发到哪"，
 * 客户是谁、卖多少钱与工厂无关（手册 5 信息隔离矩阵）。
 * 金额只展示出厂价，用于工厂自己核对自己的账。
 */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("page");
  const ts = await getTranslations("subOrder");
  const td = await getTranslations("dispatch");

  if (!isSupabaseConfigured()) return <EmptyState title={td("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("sub_orders")
    .select(
      "id, ref_no, status, due_date, expected_arrival_date, domestic_carrier, domestic_tracking_no, sub_order_items(qty, factory_price_cny, skus(sku_code, unit))",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) return <EmptyState title={td("loadFailed")} />;
  if (!data) notFound();

  const row = data as unknown as Row;
  const items = row.sub_order_items ?? [];
  const totalCny = items.reduce((sum, item) => sum + Number(item.qty) * Number(item.factory_price_cny), 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Link href="/factory/dispatches" className="text-xs text-gray-500 underline-offset-4 hover:underline">
            ← {t("factoryDispatches")}
          </Link>
          <h1 className="text-2xl font-medium">{row.ref_no}</h1>
        </div>
        <Badge tone={TONE[row.status] ?? "todo"}>{ts(`status.${row.status}`)}</Badge>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-sm desktop:grid-cols-2">
        <div className="flex gap-2">
          <dt className="text-gray-500">{td("dueDate")}</dt>
          <dd>{row.due_date ?? "—"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-gray-500">{td("expectedArrival")}</dt>
          <dd>{row.expected_arrival_date ?? "—"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-gray-500">{td("carrier")}</dt>
          <dd>{row.domestic_carrier ?? "—"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-gray-500">{td("trackingNo")}</dt>
          <dd>{row.domestic_tracking_no ?? "—"}</dd>
        </div>
      </dl>

      <section className="flex flex-col gap-2">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{td("items")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{td("sku")}</th>
                <th className="py-2 pr-4 font-normal">{td("qty")}</th>
                <th className="py-2 font-normal">{td("factoryPrice")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={index} className="border-b border-gray-100">
                  <td className="py-2 pr-4">{item.skus?.sku_code ?? "—"}</td>
                  <td className="py-2 pr-4 tabular-nums">
                    {Number(item.qty)} {item.skus?.unit ?? ""}
                  </td>
                  <td className="py-2 tabular-nums">¥{Number(item.factory_price_cny).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="py-2 pr-4 text-gray-500" colSpan={2}>
                  {td("total")}
                </td>
                <td className="py-2 tabular-nums">¥{totalCny.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <DispatchActions subOrderId={row.id} status={row.status} />
    </div>
  );
}
