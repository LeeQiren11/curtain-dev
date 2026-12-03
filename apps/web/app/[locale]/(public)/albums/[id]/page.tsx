import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/site/PageHero";
import { Flipbook } from "@/components/albums/Flipbook";
import { EmptyState } from "@/components/ui/EmptyState";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { uuidLike } from "@/lib/validation/order";
import { localeAlternates } from "@/lib/seo/alternates";
import type { Locale } from "@/lib/i18n/config";

async function load(id: string) {
  if (!uuidLike.safeParse(id).success || !isSupabaseConfigured()) return null;
  const db = await createClient();
  const { data } = await db.from("v_public_albums").select("id, title, category, source, pdf_url, pages, factory_code").eq("id", id).maybeSingle();
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }): Promise<Metadata> {
  const { locale, id } = await params;
  const album = await load(id);
  return {
    title: album ? pick(asI18n(album.title), locale as Locale) : undefined,
    alternates: localeAlternates(locale, `/albums/${id}`),
  };
}

// 电子相册阅读页（0019）：只读已发布图册（v_public_albums），翻页阅读，可下载原始 PDF
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const tsite = await getTranslations("site");
  const t = await getTranslations("albums");
  const tc = await getTranslations("category");
  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;
  const album = await load(id);
  if (!album) notFound();
  const title = pick(asI18n(album.title), l);
  const cat = album.category && album.category !== "other" ? album.category : null;

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[
        { href: "/", label: tsite("nav.home") },
        { href: "/factories", label: tsite("nav.catalog") },
        ...(cat ? [{ href: `/factories?category=${cat}`, label: tc(cat as "curtain" | "sheer" | "sofa") }] : []),
        { label: title },
      ]} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-2xl font-medium">{title}</h1>
        {album.factory_code && <span className="text-sm text-gray-500">{album.factory_code}</span>}
      </div>
      <Flipbook pages={album.pages ?? []} title={title} pdfUrl={album.pdf_url} />
    </div>
  );
}
