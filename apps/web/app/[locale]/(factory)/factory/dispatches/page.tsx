import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Link } from "@/lib/i18n/navigation";

type Row = {
  id: string;
  ref_no: string;
  status: string;
  due_date: string | null;
  expected_arrival_date: string | null;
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
 * 工厂端备货单列表（T12）。只看得到本厂的单——隔离由 RLS 保证。
 * 列表只给状态和日期，具体操作在详情页，避免列表页误点。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("page");
  const ts = await getTranslations("subOrder");
  const td = await getTranslations("dispatch");

  if (!isSupabaseConfigured()) return <EmptyState title={td("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("sub_orders")
    .select("id, ref_no, status, due_date, expected_arrival_date")
    .order("created_at", { ascending: false });

  if (error) return <EmptyState title={td("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("factoryDispatches")}</h1>

      {rows.length === 0 ? (
        <EmptyState title={td("empty")} />
      ) : (
        <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div className="flex flex-col gap-1">
                <Link href={`/factory/dispatches/${row.id}`} className="text-base underline-offset-4 hover:underline">
                  {row.ref_no}
                </Link>
                <span className="text-xs text-gray-500">
                  {td("dueDate")}：{row.due_date ?? "—"}
                  {row.expected_arrival_date ? ` · ${td("expectedArrival")}：${row.expected_arrival_date}` : ""}
                </span>
              </div>
              <Badge tone={TONE[row.status] ?? "todo"}>{ts(`status.${row.status}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
