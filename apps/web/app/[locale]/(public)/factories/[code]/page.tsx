import { Breadcrumbs } from "@/components/site/PageHero";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { Card } from "@/components/ui/Card";
import { PriceTag } from "@/components/ui/PriceTag";
import { EmptyState } from "@/components/ui/EmptyState";
import { localeAlternates } from "@/lib/seo/alternates";
import { AlbumCards, type PublicAlbum } from "@/components/albums/AlbumCards";
import type { Locale } from "@/lib/i18n/config";

// canonical 与 hreflang（A7）
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}): Promise<Metadata> {
  const { locale, code } = await params;
  return { alternates: localeAlternates(locale, `/factories/${code}`) };
}

// 厂家主页 — 任务 T07：简介、产能、认证、产品图册；不显示联系方式（v_public_* 已保证不含）
export default async function FactoryPage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const tsite = await getTranslations("site");
  const tcatalog = await getTranslations("catalog");

  if (!isSupabaseConfigured()) return <EmptyState title={tcatalog("unavailable")} />;

  const db = await createClient();
  const { data: factory } = await db.from("v_public_factories").select("*").eq("code", code).maybeSingle();

  if (!factory) notFound();

  const { data: skus } = await db
    .from("v_public_skus")
    .select("id, product_id, sku_code, images, sell_price_usd, category, product_name, unit")
    .eq("factory_code", code);
  const { data: albums } = await db
    .from("v_public_albums")
    .select("id, title, cover_url, page_count, factory_code, source, category")
    .eq("factory_code", code)
    .order("sort")
    .order("published_at", { ascending: false });
  const talbum = await getTranslations("albums");

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <Breadcrumbs crumbs={[{ href: "/", label: tsite("nav.home") }, { href: "/factories", label: tsite("nav.catalog") }, { label: pick(asI18n(factory.name), l) }]} />
        <p className="text-sm text-gray-700">{factory.code}</p>
        <h1 className="text-xl font-medium">{pick(asI18n(factory.name), l)}</h1>
        {factory.intro && <p className="max-w-2xl text-base text-gray-700">{pick(asI18n(factory.intro), l)}</p>}
      </section>

      {(factory.capacity || factory.certifications) && (
        <section className="grid gap-4 tablet:grid-cols-2">
          {factory.capacity && (
            <div className="flex flex-col gap-1 border border-gray-100 p-4">
              <h2 className="text-sm text-gray-700">{tcatalog("capacity")}</h2>
              <p className="text-base">{pick(asI18n(factory.capacity), l)}</p>
            </div>
          )}
          {factory.certifications && (
            <div className="flex flex-col gap-1 border border-gray-100 p-4">
              <h2 className="text-sm text-gray-700">{tcatalog("certifications")}</h2>
              <p className="text-base">{pick(asI18n(factory.certifications), l)}</p>
            </div>
          )}
        </section>
      )}

      {(albums ?? []).length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="border-b border-ink pb-2 text-lg font-medium">{talbum("publicTitle")}</h2>
          <AlbumCards albums={(albums ?? []) as PublicAlbum[]} locale={l} />
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{tcatalog("products")}</h2>
        {!skus || skus.length === 0 ? (
          <p className="text-sm text-gray-700">{tcatalog("noProducts")}</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 tablet:grid-cols-3 desktop:grid-cols-4">
            {skus.map((s) => (
              <Link key={s.id} href={`/products/${s.id}`}>
                <Card
                  image={s.images?.[0]}
                  title={pick(asI18n(s.product_name), l)}
                  meta={s.sku_code}
                >
                  <PriceTag usd={s.sell_price_usd ?? 0} unit={s.unit ?? undefined} />
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
