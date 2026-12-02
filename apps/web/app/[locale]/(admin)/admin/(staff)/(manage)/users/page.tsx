import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { FlagButton } from "@/components/admin/FlagButton";

type Row = {
  id: string;
  full_name: string | null;
  company: string | null;
  role: string;
  country_code: string | null;
  is_active: boolean;
};

/**
 * 用户管理（T17）：查看账号与角色，启用/停用。
 *
 * 只提供停用，不提供改角色——角色决定 RLS 可见范围（客服还带语言与国家范围），
 * 属于需要二次确认的高风险操作，先不在这个页面开放。停用后 auth_role() 返回 null，
 * 该账号立刻失去所有权限（见 lib/auth/session.ts）。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("profiles")
    .select("id, full_name, company, role, country_code, is_active")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("usersTitle")}</h1>
      <p className="text-sm text-gray-500">{t("usersHint")}</p>

      {rows.length === 0 ? (
        <EmptyState title={t("noRows")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{t("user")}</th>
                <th className="py-2 pr-4 font-normal">{t("role")}</th>
                <th className="py-2 pr-4 font-normal">{t("countryLabel")}</th>
                <th className="py-2 pr-4 font-normal">{t("status")}</th>
                <th className="py-2 font-normal">{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100">
                  <td className="py-2 pr-4">
                    <span className="block">{row.full_name || "—"}</span>
                    {row.company && <span className="block text-xs text-gray-500">{row.company}</span>}
                  </td>
                  <td className="py-2 pr-4">{row.role}</td>
                  <td className="py-2 pr-4">{row.country_code ?? "—"}</td>
                  <td className="py-2 pr-4">
                    <Badge tone={row.is_active ? "done" : "alert"}>{row.is_active ? t("active") : t("inactive")}</Badge>
                  </td>
                  <td className="py-2">
                    <FlagButton
                      kind="user"
                      id={row.id}
                      value={row.is_active}
                      onLabel={t("activate")}
                      offLabel={t("deactivate")}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
