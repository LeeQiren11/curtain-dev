import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { getPublicCatalog } from "@/lib/sites-backend/catalog-server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Locale } from "@/lib/i18n/config";

const CATEGORIES = ["curtain", "sheer", "sofa"] as const;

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
  const t = await getTranslations("page");
  const tc = await getTranslations("category");
  const tcatalog = await getTranslations("catalog");

  const catalog = await getPublicCatalog();
  if (!catalog) return <EmptyState title={tcatalog("unavailable")} />;

  const selectedCategory = CATEGORIES.find((value) => value === category);
  const filtered = await catalog.listFactories(selectedCategory);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-medium">{t("factories")}</h1>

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
