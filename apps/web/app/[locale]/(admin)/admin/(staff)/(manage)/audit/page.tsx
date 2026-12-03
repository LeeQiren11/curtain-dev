import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { EmptyState } from "@/components/ui/EmptyState";

type Row = {
  id: number;
  at: string;
  actor_role: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
};

/**
 * 审计日志（T17）。只读——audit_logs 对 authenticated 已 revoke update/delete（0001），
 * 页面也不需要提供任何写操作。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("audit_logs")
    .select("id, at, actor_role, action, table_name, record_id")
    .order("at", { ascending: false })
    .limit(50);

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("auditTitle")}</h1>
      <p className="text-sm text-gray-500">{t("auditHint")}</p>

      {rows.length === 0 ? (
        <EmptyState title={t("noRows")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{t("time")}</th>
                <th className="py-2 pr-4 font-normal">{t("actorRole")}</th>
                <th className="py-2 pr-4 font-normal">{t("action")}</th>
                <th className="py-2 pr-4 font-normal">{t("table")}</th>
                <th className="py-2 font-normal">{t("record")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100">
                  <td className="py-2 pr-4 tabular-nums">{new Date(row.at).toLocaleString()}</td>
                  <td className="py-2 pr-4">{row.actor_role ?? "—"}</td>
                  <td className="py-2 pr-4">{row.action}</td>
                  <td className="py-2 pr-4">{row.table_name}</td>
                  <td className="py-2 text-xs text-gray-500">{row.record_id ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
