import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { FlagButton } from "@/components/admin/FlagButton";
import type { Locale } from "@/lib/i18n/config";

type Row = { code: string; name: unknown; enabled: boolean; currency: string; default_locale: string; sort: number };

function pickText(value: unknown, locale: string): string {
  if (!value || typeof value !== "object") return "—";
  const map = value as Record<string, string>;
  return map[locale] || map.en || map.zh || "—";
}

/**
 * 国家开关（T06）：只有 enabled 的国家出现在国家选择器里。
 * 手册 15.1 T02 的验收是「四个国家中只有 VN、ID 的 enabled=true」，这个页面就是那条规则的日常入口。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("countries")
    .select("code, name, enabled, currency, default_locale, sort")
    .order("sort");

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("countriesTitle")}</h1>
      <p className="text-sm text-gray-500">{t("countriesHint")}</p>

      {rows.length === 0 ? (
        <EmptyState title={t("noRows")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{t("code")}</th>
                <th className="py-2 pr-4 font-normal">{t("name")}</th>
                <th className="py-2 pr-4 font-normal">{t("currency")}</th>
                <th className="py-2 pr-4 font-normal">{t("defaultLocale")}</th>
                <th className="py-2 pr-4 font-normal">{t("enabled")}</th>
                <th className="py-2 font-normal">{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.code} className="border-b border-gray-100">
                  <td className="py-2 pr-4">{row.code}</td>
                  <td className="py-2 pr-4">{pickText(row.name, locale as Locale)}</td>
                  <td className="py-2 pr-4">{row.currency}</td>
                  <td className="py-2 pr-4">{row.default_locale}</td>
                  <td className="py-2 pr-4">
                    <Badge tone={row.enabled ? "done" : "todo"}>{row.enabled ? t("yes") : t("no")}</Badge>
                  </td>
                  <td className="py-2">
                    <FlagButton
                      kind="country"
                      id={row.code}
                      value={row.enabled}
                      onLabel={t("enable")}
                      offLabel={t("disable")}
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
