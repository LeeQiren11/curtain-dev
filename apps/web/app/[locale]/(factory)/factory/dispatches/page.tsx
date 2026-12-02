import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";

type Row = {
  id: string;
  ref_no: string;
  status: string;
  due_date: string | null;
  created_at: string;
};

const DISPATCH_TONE: Record<string, "done" | "active" | "todo" | "alert"> = {
  received: "done",
  batched: "done",
  closed: "done",
  qc_failed: "alert",
  dispatched: "active",
  accepted: "active",
  in_production: "active",
  shipped_to_warehouse: "active",
  ready_for_batch: "active",
};

// factoryDispatches — 工厂备货单列表（最小真实页）。只看到本厂备货单（RLS 保证），页面不做过滤。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("factory");
  const ts = await getTranslations("subOrder");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("sub_orders")
    .select("id, ref_no, status, due_date, created_at")
    .order("created_at", { ascending: false });

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("dispatchesTitle")}</h1>

      {rows.length === 0 ? (
        <EmptyState title={t("noDispatches")} />
      ) : (
        <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 p-4">
              <div className="flex flex-col gap-1">
                <span className="text-base">{row.ref_no}</span>
                <span className="text-xs text-gray-500 tabular-nums">
                  {row.due_date ? formatDate(row.due_date, l) : formatDate(row.created_at, l)}
                </span>
              </div>
              <Badge tone={DISPATCH_TONE[row.status] ?? "active"}>{ts(`status.${row.status}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
