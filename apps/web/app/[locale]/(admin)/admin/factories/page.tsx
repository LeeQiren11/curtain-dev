import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { FlagButton } from "@/components/admin/FlagButton";
import type { Locale } from "@/lib/i18n/config";

type Row = { id: string; code: string; name: unknown; is_public: boolean; profile_status: string; certifications: unknown };

function pickText(value: unknown, locale: string): string {
  if (!value || typeof value !== "object") return "—";
  const map = value as Record<string, string>;
  return map[locale] || map.en || map.zh || "—";
}

/** 厂家管理（T17）：查看资料状态与是否公开，控制公开开关。资料审核在 /admin/products 的队列里。 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("factories")
    .select("id, code, name, is_public, profile_status, certifications")
    .order("code");

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("factoriesTitle")}</h1>
      <p className="text-sm text-gray-500">{t("factoriesHint")}</p>

      {rows.length === 0 ? (
        <EmptyState title={t("noRows")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{t("code")}</th>
                <th className="py-2 pr-4 font-normal">{t("name")}</th>
                <th className="py-2 pr-4 font-normal">{t("profileStatusLabel")}</th>
                <th className="py-2 pr-4 font-normal">{t("public")}</th>
                <th className="py-2 font-normal">{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100">
                  <td className="py-2 pr-4">{row.code}</td>
                  <td className="py-2 pr-4">{pickText(row.name, locale as Locale)}</td>
                  <td className="py-2 pr-4">
                    <Badge tone={row.profile_status === "pending_review" ? "active" : "done"}>
                      {t(`profileStatus.${row.profile_status}`)}
                    </Badge>
                  </td>
                  <td className="py-2 pr-4">
                    <Badge tone={row.is_public ? "done" : "todo"}>{row.is_public ? t("yes") : t("no")}</Badge>
                  </td>
                  <td className="py-2">
                    <FlagButton
                      kind="factory"
                      id={row.id}
                      value={row.is_public}
                      onLabel={t("makePublic")}
                      offLabel={t("unmakePublic")}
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
