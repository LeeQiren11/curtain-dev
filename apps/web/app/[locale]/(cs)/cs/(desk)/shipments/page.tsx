import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ShipmentEventForm } from "@/components/cs/ShipmentEventForm";
import { nodeProgress } from "@/lib/shipments/nodes";

type Event = { node: string; occurred_at: string };
type Row = {
  id: string;
  order_no: string;
  status: string;
  shipment_events: Event[] | null;
};

/**
 * 物流进度登记（替代 GPS，负责人 2026-12-02 决定）。
 *
 * 客服在这里给订单登记节点：备货 → 打包 → 中国段发货 → 出口报关 → 装柜 → 离港 →
 * 海运中 → 到港 → 目的港清关 → 派送中 → 已签收。
 * 可见范围由 RLS（fn_order_visible）决定：客服只看负责国家的订单，仓库与管理员看全部。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("shipment");
  const to = await getTranslations("order");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("orders")
    .select("id, order_no, status, shipment_events(node, occurred_at)")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("title")}</h1>
      <p className="text-sm text-gray-500">{t("hint")}</p>

      {rows.length === 0 ? (
        <EmptyState title={t("noOrders")} />
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((row) => {
            const events = [...(row.shipment_events ?? [])].sort((a, b) =>
              a.occurred_at.localeCompare(b.occurred_at),
            );
            const latest = events.at(-1);
            return (
              <li key={row.id} className="flex flex-col gap-3 border border-gray-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-base">{row.order_no}</span>
                    <span className="text-xs text-gray-500">
                      {to(`status.${row.status}`)}
                      {latest
                        ? ` · ${t(`node.${latest.node}`)} · ${new Date(latest.occurred_at).toLocaleString()}`
                        : ` · ${t("noEvents")}`}
                    </span>
                  </div>
                  <Badge tone={latest ? "active" : "todo"}>
                    {latest ? `${nodeProgress(latest.node)}%` : t("notStarted")}
                  </Badge>
                </div>

                <ShipmentEventForm orderId={row.id} />

                {events.length > 0 && (
                  <ol className="flex flex-col gap-1 border-l border-gray-300 pl-3 text-xs text-gray-600">
                    {events.map((e, i) => (
                      <li key={i}>
                        {new Date(e.occurred_at).toLocaleString()} · {t(`node.${e.node}`)}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
