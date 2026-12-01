import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProfileForm } from "@/components/factory/ProfileForm";

type FactoryRow = {
  name: unknown;
  intro: unknown;
  capacity: unknown;
  certifications: string[] | null;
  cover_url: string | null;
  profile_status: string | null;
  profile_draft: unknown;
};

function asText(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  return value as Record<string, string>;
}

/**
 * 厂家资料（T07A）。工厂只能读到自己这一行（RLS factories_select_own）。
 * 有未审核草稿时先回填草稿，避免工厂重复录入。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("factory");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("factories")
    .select("name, intro, capacity, certifications, cover_url, profile_status, profile_draft")
    .maybeSingle();

  if (error) return <EmptyState title={t("loadFailed")} />;
  if (!data) return <EmptyState title={t("noFactory")} />;

  const row = data as unknown as FactoryRow;
  const draft = (row.profile_draft ?? null) as Record<string, unknown> | null;

  const initial = {
    name: asText(draft?.name ?? row.name),
    intro: asText(draft?.intro ?? row.intro),
    capacity: asText(draft?.capacity ?? row.capacity),
    certifications: (draft?.certifications as string[] | undefined) ?? row.certifications ?? [],
    coverUrl: ((draft?.cover_url as string | undefined) ?? row.cover_url) ?? "",
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-medium">{t("profileTitle")}</h1>
        {row.profile_status && (
          <Badge tone={row.profile_status === "pending_review" ? "active" : "done"}>
            {t(`profileStatus.${row.profile_status}`)}
          </Badge>
        )}
      </div>
      <p className="text-sm text-gray-500">{t("profileHint")}</p>
      <ProfileForm initial={initial} />
    </div>
  );
}
