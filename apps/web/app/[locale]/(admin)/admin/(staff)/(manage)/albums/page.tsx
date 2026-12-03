import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AlbumUploader } from "@/components/albums/AlbumUploader";
import { AlbumAdminList, type AlbumRow } from "@/components/albums/AlbumAdminList";
import { EmptyState } from "@/components/ui/EmptyState";
import { createClient } from "@/lib/supabase/server";
import type { Locale } from "@/lib/i18n/config";

// 管理员：审核工厂提交的电子图册，或直接上传平台图册（直接发布）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("albums");
  const tb = await getTranslations("backoffice");
  const db = await createClient();
  const { data, error } = await db
    .from("catalog_albums")
    .select("id, title, category, source, status, review_note, cover_url, pages, pdf_url, created_at, factories(code)")
    .order("status", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as unknown as AlbumRow[];
  const pending = rows.filter((r) => r.status === "pending_review");
  const others = rows.filter((r) => r.status !== "pending_review");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("adminTitle") }]} title={t("adminTitle")} meta={t("adminIntro")} />
      {error && <EmptyState title={t("loadFailed")} />}
      <h2 className="text-lg font-medium">{t("pendingTitle", { n: pending.length })}</h2>
      <AlbumAdminList rows={pending} locale={locale as Locale} mode="admin" />
      <AlbumUploader isAdmin />
      <h2 className="text-lg font-medium">{t("allTitle")}</h2>
      <AlbumAdminList rows={others} locale={locale as Locale} mode="admin" />
    </div>
  );
}
