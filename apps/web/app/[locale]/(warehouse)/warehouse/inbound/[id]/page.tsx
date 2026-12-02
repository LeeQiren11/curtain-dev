import { notFound } from "next/navigation";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Link } from "@/lib/i18n/navigation";
import { formatDate, formatNumber } from "@/lib/i18n/format";
import { dispatchTone } from "@/lib/order/tone";
import { uuidLike } from "@/lib/validation/order";
import {
  INBOUND_LINE_COLUMNS,
  INBOUND_STATUS,
  INBOUND_SUB_ORDER_COLUMNS,
  resolveInboundDetail,
  type InboundLine,
  type InboundSubOrder,
} from "@/lib/warehouse/inbound";
import type { Locale } from "@/lib/i18n/config";
import { ReceiveForm } from "./ReceiveForm";

// whInboundItem — 备货单入库详情与收货。
// 明细只从 v_warehouse_pick 取 sku_code 与 qty（不取订单号与匿名代号）；查不到明细视为数据异常，不能收货。
// 收货表单只对 warehouse 显示，且只在备货单处于"已发往仓库"时显示；管理员只读（fn_wh_receive 只允许仓库）。
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  if (!uuidLike.safeParse(id).success) notFound();

  const t = await getTranslations("warehouse");
  const ts = await getTranslations("subOrder");

  const back = (
    <Link href="/warehouse/inbound" className="text-sm text-gray-500 underline">
      {t("backToList")}
    </Link>
  );

  if (!isSupabaseConfigured()) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <EmptyState title={t("unavailable")} />
      </div>
    );
  }

  const session = await getSession();
  const db = await createClient();
  const sub = await db.from("sub_orders").select(INBOUND_SUB_ORDER_COLUMNS).eq("id", id).maybeSingle();
  const subOrder = (sub.data ?? null) as unknown as InboundSubOrder | null;

  // 备货单读取失败或不存在时，不再查明细
  const lines =
    sub.error || !subOrder
      ? { data: null, error: null }
      : await db.from("v_warehouse_pick").select(INBOUND_LINE_COLUMNS).eq("sub_order_id", id);

  const state = resolveInboundDetail({
    subOrderError: Boolean(sub.error),
    subOrderFound: Boolean(subOrder),
    linesError: Boolean(lines.error),
    lines: (lines.data ?? null) as unknown as InboundLine[] | null,
  });

  if (state.kind === "not_found") notFound();
  if (state.kind === "load_failed" || !subOrder) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <EmptyState title={t("loadFailed")} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {back}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-medium">{t("detailTitle", { ref: subOrder.ref_no })}</h1>
        <Badge tone={dispatchTone(subOrder.status)}>{ts(`status.${subOrder.status}`)}</Badge>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <dt className="text-gray-500">{t("expectedArrivalLabel")}</dt>
          <dd className="tabular-nums">
            {subOrder.expected_arrival_date ? formatDate(subOrder.expected_arrival_date, l) : t("noExpectedArrival")}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-gray-500">{t("carrier")}</dt>
          <dd>{subOrder.domestic_carrier || "—"}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-gray-500">{t("trackingNo")}</dt>
          <dd className="tabular-nums">{subOrder.domestic_tracking_no || "—"}</dd>
        </div>
      </dl>

      <h2 className="text-lg font-medium">{t("linesTitle")}</h2>

      {state.kind === "anomaly" ? (
        <EmptyState title={t("dataAnomaly")} />
      ) : (
        <table className="w-full border border-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr>
              <th className="p-3 font-normal">{t("sku")}</th>
              <th className="p-3 text-right font-normal">{t("qty")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {state.lines.map((line, i) => (
              <tr key={`${line.sku_code}-${i}`}>
                <td className="p-3">{line.sku_code}</td>
                <td className="p-3 text-right tabular-nums">{formatNumber(line.qty, l, 3)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-200">
              <td className="p-3 text-gray-500">{t("totalQty")}</td>
              <td className="p-3 text-right tabular-nums">{formatNumber(state.totalQty, l, 3)}</td>
            </tr>
          </tfoot>
        </table>
      )}

      {state.kind === "ok" && subOrder.status === INBOUND_STATUS && session?.role === "warehouse" && (
        <ReceiveForm subOrderId={subOrder.id} refNo={subOrder.ref_no} userId={session.userId} />
      )}
      {state.kind === "ok" && subOrder.status === INBOUND_STATUS && session?.role !== "warehouse" && (
        <p className="text-sm text-gray-500">{t("receiveWarehouseOnly")}</p>
      )}
    </div>
  );
}
