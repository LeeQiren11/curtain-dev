import { Breadcrumbs } from "@/components/site/PageHero";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { localeAlternates } from "@/lib/seo/alternates";
import type { Locale } from "@/lib/i18n/config";

const CATEGORIES = ["curtain", "sheer", "sofa"] as const;

// canonical 与 hreflang（A7）
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: localeAlternates(locale, "/factories") };
}

// 厂家列表 — 任务 T07：图册形式，按品类筛选（?category=curtain|sheer|sofa）
export default async function FactoriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const { locale } = await params;
  const { category } = await searchParams;
  const l = locale as Locale;
  setRequestLocale(locale);
  const tsite = await getTranslations("site");
  const t = await getTranslations("page");
  const tc = await getTranslations("category");
  const tcatalog = await getTranslations("catalog");

  if (!isSupabaseConfigured()) return <EmptyState title={tcatalog("unavailable")} />;

  const db = await createClient();
  const [{ data: factories }, { data: skus }] = await Promise.all([
    db.from("v_public_factories").select("id, code, name, intro, cover_url").order("code"),
    db.from("v_public_skus").select("factory_code, category"),
  ]);

  // 构建 厂家 code → 品类集合 映射，用于品类筛选
  const catsByFactory = new Map<string, Set<string>>();
  for (const s of skus ?? []) {
    if (!s.factory_code || !s.category) continue;
    if (!catsByFactory.has(s.factory_code)) catsByFactory.set(s.factory_code, new Set());
    catsByFactory.get(s.factory_code)!.add(s.category);
  }

  const filtered =
    category && CATEGORIES.includes(category as (typeof CATEGORIES)[number])
      ? (factories ?? []).filter((f) => f.code && catsByFactory.get(f.code)?.has(category))
      : (factories ?? []);

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs crumbs={[{ href: "/", label: tsite("nav.home") }, { label: tsite("nav.catalog") }]} />
      <h1 className="font-display text-2xl font-medium">{t("factories")}</h1>

      {/* 品类筛选（线） */}
      <nav className="flex flex-wrap gap-6 border-b border-gray-100">
        <Link
          href="/factories"
          className={`min-h-touch border-b-2 text-sm ${!category ? "border-ink text-ink" : "border-transparent text-gray-700"}`}
        >
          {tcatalog("allCategories")}
        </Link>
        {CATEGORIES.map((c) => (
          <Link
            key={c}
            href={{ pathname: "/factories", query: { category: c } }}
            className={`min-h-touch border-b-2 text-sm ${category === c ? "border-ink text-ink" : "border-transparent text-gray-700"}`}
          >
            {tc(c)}
          </Link>
        ))}
      </nav>

      {filtered.length === 0 ? (
        <EmptyState title={tcatalog("noProducts")} />
      ) : (
        <div className="grid grid-cols-2 gap-4 tablet:grid-cols-3 desktop:grid-cols-4">
          {filtered.map((f) => (
            <Link key={f.id} href={`/factories/${f.code}`}>
              <Card image={f.cover_url} title={pick(asI18n(f.name), l)} meta={f.code} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
