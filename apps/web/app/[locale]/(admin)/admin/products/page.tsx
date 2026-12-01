import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductReviewActions } from "@/components/admin/ProductReviewActions";
import { ProfileReviewActions } from "@/components/admin/ProfileReviewActions";
import type { Locale } from "@/lib/i18n/config";

type Named = { code: string | null; name: unknown } | null;

type ProductRow = {
  id: string;
  category: string;
  name: unknown;
  description: unknown;
  cover_url: string | null;
  status: string;
  factories: Named;
  skus: { sku_code: string; moq: number; unit: string }[] | null;
};

type ProfileRow = {
  id: string;
  code: string | null;
  name: unknown;
  profile_draft: unknown;
};

/** 产品状态 → 点状态（10.4）。与工厂端保持同一映射；T07A 合并后可抽到共享模块。 */
function productTone(status: string): "done" | "active" | "todo" | "alert" {
  if (status === "published") return "done";
  if (status === "pending_review") return "active";
  if (status === "hidden") return "alert";
  return "todo";
}

function pickText(value: unknown, locale: string): string {
  if (!value || typeof value !== "object") return "—";
  const map = value as Record<string, string>;
  return map[locale] || map.en || map.zh || "—";
}

/**
 * 运营审核队列（T17A）：工厂提交的产品与资料在这里发布或驳回。
 * 发布动作调用 fn_admin_publish_product —— 它会标记译文已校对并重算售价，
 * 前端不做任何价格计算。没有这个入口，工厂提交的东西永远到不了公开图册。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("review");
  const tc = await getTranslations("category");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const supabase = await createClient();
  const [pendingProducts, allProducts, pendingProfiles] = await Promise.all([
    supabase
      .from("products")
      .select("id, category, name, description, cover_url, status, factories(code, name), skus(sku_code, moq, unit)")
      .eq("status", "pending_review")
      .order("created_at", { ascending: true }),
    supabase
      .from("products")
      .select("id, category, name, description, cover_url, status, factories(code, name), skus(sku_code, moq, unit)")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("factories").select("id, code, name, profile_draft").eq("profile_status", "pending_review"),
  ]);

  if (pendingProducts.error || allProducts.error || pendingProfiles.error) {
    return <EmptyState title={t("loadFailed")} />;
  }

  const pending = (pendingProducts.data ?? []) as unknown as ProductRow[];
  const all = (allProducts.data ?? []) as unknown as ProductRow[];
  const profiles = (pendingProfiles.data ?? []) as unknown as ProfileRow[];

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-medium">{t("title")}</h1>

      <section className="flex flex-col gap-3">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("pendingProducts")}</h2>
        {pending.length === 0 ? (
          <EmptyState title={t("noPending")} />
        ) : (
          <ul className="flex flex-col gap-4">
            {pending.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 border border-gray-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex gap-3">
                    {row.cover_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={row.cover_url} alt="" className="h-16 w-16 border border-gray-300 object-cover" />
                    ) : (
                      <div className="h-16 w-16 border border-dashed border-gray-300" aria-hidden />
                    )}
                    <div className="flex flex-col gap-1">
                      <span className="text-base">{pickText(row.name, locale as Locale)}</span>
                      <span className="text-xs text-gray-500">
                        {tc(row.category as "curtain")} · {row.factories?.code ?? "—"}
                      </span>
                      <span className="text-xs text-gray-500">{pickText(row.description, locale as Locale)}</span>
                    </div>
                  </div>
                  <ProductReviewActions productId={row.id} status={row.status} />
                </div>

                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-left text-gray-700">
                      <th className="py-1 pr-4 font-normal">{t("skuCode")}</th>
                      <th className="py-1 pr-4 font-normal">{t("moq")}</th>
                      <th className="py-1 font-normal">{t("skus")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(row.skus ?? []).map((sku) => (
                      <tr key={sku.sku_code} className="border-b border-gray-100">
                        <td className="py-1 pr-4">{sku.sku_code}</td>
                        <td className="py-1 pr-4 tabular-nums">{sku.moq}</td>
                        <td className="py-1">{sku.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("pendingProfiles")}</h2>
        {profiles.length === 0 ? (
          <EmptyState title={t("noPendingProfiles")} />
        ) : (
          <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
            {profiles.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex flex-col gap-1">
                  <span className="text-base">
                    {pickText(row.name, locale as Locale)} <span className="text-xs text-gray-500">{row.code}</span>
                  </span>
                  <span className="text-xs text-gray-500">
                    {pickText((row.profile_draft as Record<string, unknown> | null)?.intro, locale as Locale)}
                  </span>
                </div>
                <ProfileReviewActions factoryId={row.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("allProducts")}</h2>
        {all.length === 0 ? (
          <EmptyState title={t("noProducts")} />
        ) : (
          <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
            {all.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span className="text-sm">
                  {pickText(row.name, locale as Locale)}
                  <span className="ml-2 text-xs text-gray-500">
                    {row.factories?.code ?? "—"} · {tc(row.category as "curtain")}
                  </span>
                </span>
                <div className="flex items-center gap-3">
                  <Badge tone={productTone(row.status)}>{t(`status.${row.status}`)}</Badge>
                  <ProductReviewActions productId={row.id} status={row.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
