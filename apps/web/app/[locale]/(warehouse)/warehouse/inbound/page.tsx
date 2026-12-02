import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Link } from "@/lib/i18n/navigation";
import { formatDate } from "@/lib/i18n/format";
import { dispatchTone } from "@/lib/order/tone";
import { INBOUND_STATUS, INBOUND_SUB_ORDER_COLUMNS, type InboundSubOrder } from "@/lib/warehouse/inbound";
import type { Locale } from "@/lib/i18n/config";

// whInbound — 仓库入库列表（只读）。只列"已发往仓库"的备货单，预计到仓日期升序、未填的排最后。
// 角色守卫在 warehouse/layout.tsx（warehouse、admin）。页面不读客户资料与价格，见 lib/warehouse/inbound.ts。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("warehouse");
  const ts = await getTranslations("subOrder");

  const header = (
    <>
      <h1 className="text-2xl font-medium">{t("inboundTitle")}</h1>
      <p className="text-sm text-gray-500">{t("inboundHint")}</p>
    </>
  );

  if (!isSupabaseConfigured()) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <EmptyState title={t("unavailable")} />
      </div>
    );
  }

  const db = await createClient();
  const { data, error } = await db
    .from("sub_orders")
    .select(INBOUND_SUB_ORDER_COLUMNS)
    .eq("status", INBOUND_STATUS)
    .order("expected_arrival_date", { ascending: true, nullsFirst: false })
    .order("ref_no", { ascending: true });

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <EmptyState title={t("loadFailed")} />
      </div>
    );
  }
  const rows = (data ?? []) as unknown as InboundSubOrder[];

  return (
    <div className="flex flex-col gap-4">
      {header}

      {rows.length === 0 ? (
        <EmptyState title={t("noInbound")} />
      ) : (
        <>
          <p className="text-sm text-gray-700">{t("pendingCount", { count: rows.length })}</p>
          <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
            {rows.map((row) => (
              <li key={row.id}>
                <Link href={`/warehouse/inbound/${row.id}`} className="flex items-center justify-between gap-3 p-4">
                  <div className="flex flex-col gap-1">
                    <span className="text-base">{row.ref_no}</span>
                    <span className="text-xs text-gray-500 tabular-nums">
                      {row.expected_arrival_date
                        ? t("expectedArrival", { date: formatDate(row.expected_arrival_date, l) })
                        : t("noExpectedArrival")}
                    </span>
                    {(row.domestic_carrier || row.domestic_tracking_no) && (
                      <span className="text-xs text-gray-500">
                        {[row.domestic_carrier, row.domestic_tracking_no].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </div>
                  <Badge tone={dispatchTone(row.status)}>{ts(`status.${row.status}`)}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
