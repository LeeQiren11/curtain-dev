import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AlbumUploader } from "@/components/albums/AlbumUploader";
import { AlbumAdminList, type AlbumRow } from "@/components/albums/AlbumAdminList";
import { EmptyState } from "@/components/ui/EmptyState";
import { createClient } from "@/lib/supabase/server";
import type { Locale } from "@/lib/i18n/config";

// 工厂电子图册（0019）：上传 PDF 或图片自动生成翻页图册，提交后由平台审核发布到前台样本分类
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("albums");
  const tb = await getTranslations("backoffice");
  const db = await createClient();
  const { data, error } = await db
    .from("catalog_albums")
    .select("id, title, category, source, status, review_note, cover_url, pages, pdf_url, created_at")
    .order("created_at", { ascending: false });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("factoryTitle") }]} title={t("factoryTitle")} meta={t("factoryIntro")} />
      <AlbumUploader />
      <h2 className="text-lg font-medium">{t("mine")}</h2>
      {error ? <EmptyState title={t("loadFailed")} /> : <AlbumAdminList rows={(data ?? []) as AlbumRow[]} locale={locale as Locale} mode="factory" />}
    </div>
  );
}
