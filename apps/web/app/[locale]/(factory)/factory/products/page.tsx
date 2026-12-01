import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NewProductDialog } from "@/components/factory/NewProductDialog";
import { productTone } from "@/lib/factory/products";

type Row = {
  id: string;
  category: string;
  name: unknown;
  status: string;
  skus: { id: string }[] | null;
};

function localizedName(name: unknown, locale: string): string {
  if (!name || typeof name !== "object") return "—";
  const map = name as Record<string, string>;
  return map[locale] || map.en || map.zh || "—";
}

/**
 * 工厂端产品管理（T07A）。只能看到本厂产品——隔离由 RLS 保证，页面不做过滤。
 * 提交后进入 pending_review，需运营后台审核发布；工厂无法自行发布。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("factory");
  const tc = await getTranslations("category");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, category, name, status, skus(id)")
    .order("created_at", { ascending: false });

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-medium">{t("productsTitle")}</h1>
        <NewProductDialog />
      </div>

      <p className="text-sm text-gray-500">{t("productsHint")}</p>

      {rows.length === 0 ? (
        <EmptyState title={t("noProducts")} />
      ) : (
        <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div className="flex flex-col gap-1">
                <span className="text-base">{localizedName(row.name, locale)}</span>
                <span className="text-xs text-gray-500">
                  {tc(row.category as "curtain")} · {t("skuCount", { count: row.skus?.length ?? 0 })}
                </span>
              </div>
              <Badge tone={productTone(row.status)}>{t(`status.${row.status}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
