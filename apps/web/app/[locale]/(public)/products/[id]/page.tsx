import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { getPublicCatalog } from "@/lib/sites-backend/catalog-server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { PriceTag } from "@/components/ui/PriceTag";
import { ProductSkuPicker } from "./ProductSkuPicker";
import { AddToCartButton } from "./AddToCartButton";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Locale } from "@/lib/i18n/config";

// 产品详情 — 任务 T07：图集、SKU 选择、含税价、起订量、交期、加入购物车（只读 v_public_skus）
// TODO(question) Q-T07: /products/[id] 的 id 按 SKU id 实现（v_public_skus 主键），同产品多 SKU 经 product_id 关联供选择。
export default async function ProductPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const tcatalog = await getTranslations("catalog");
  const tc = await getTranslations("category");

  const catalog = await getPublicCatalog();
  if (!catalog) return <EmptyState title={tcatalog("unavailable")} />;

  const sku = await catalog.getSku(id);
  if (!sku) notFound();

  const [siblings, catalogKey, adminText] = await Promise.all([
    catalog.productSkus(sku.product_id), catalog.getProductCatalogKey(sku.product_id), getTranslations("catalogAdmin"),
  ]);

  const name = pick(asI18n(sku.product_name), l);
  const category = sku.category;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-8 tablet:grid-cols-2">
        {/* 图集 */}
        <div className="flex flex-col gap-2">
          <div className="aspect-[4/5] w-full bg-gray-100">
            {sku.images?.[0] ? (
              // eslint-disable-next-line @next/next/no-img-element -- 缩略图在上传时生成
              <img src={sku.images[0]} alt={name} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full bg-dots bg-dotgrid" aria-hidden />
            )}
          </div>
          {sku.images && sku.images.length > 1 && (
            <div className="flex gap-2">
              {sku.images.map((img, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={img} alt="" loading="lazy" className="h-16 w-16 object-cover" />
              ))}
            </div>
          )}
        </div>

        {/* 信息 */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Link href={`/factories/${sku.factory_code}`} className="text-sm text-gray-700">
              {sku.factory_code}
            </Link>
            <h1 className="text-xl font-medium">{name}</h1>
            <p className="text-sm text-gray-700">{tc(category)}</p>
          </div>

          {catalogKey && <a className="underline" href={`/api/sites/catalog-media/${catalogKey}`}>{adminText("pdf")}</a>}

          <PriceTag usd={sku.sell_price_usd ?? 0} unit={sku.unit ?? undefined} />

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-y border-gray-100 py-4 text-sm">
            <dt className="text-gray-700">{tcatalog("moq")}</dt>
            <dd className="tabular-nums">{sku.moq ?? 0} {sku.unit ?? ""}</dd>
            {sku.lead_time_days != null && (
              <>
                <dt className="text-gray-700">{tcatalog("leadTime")}</dt>
                <dd className="tabular-nums">{sku.lead_time_days} {tcatalog("days")}</dd>
              </>
            )}
            {sku.width_cm != null && (
              <>
                <dt className="text-gray-700">{tcatalog("width")}</dt>
                <dd className="tabular-nums">{sku.width_cm} {tcatalog("cm")}</dd>
              </>
            )}
            {sku.weight_gsm != null && (
              <>
                <dt className="text-gray-700">{tcatalog("weight")}</dt>
                <dd className="tabular-nums">{sku.weight_gsm} {tcatalog("gsm")}</dd>
              </>
            )}
          </dl>

          {/* SKU 选择（客户端，切换规格后跳转到对应 SKU 详情） */}
          {siblings && siblings.length > 1 && (
            <ProductSkuPicker
              productId={sku.product_id ?? ""}
              skus={siblings.map((s) => ({
                id: s.id ?? "",
                sku_code: s.sku_code ?? "",
                color: asI18n(s.color),
                width_cm: s.width_cm,
                weight_gsm: s.weight_gsm,
              }))}
              currentId={sku.id ?? ""}
            />
          )}

          {/* 加入购物车（T09）：写入 localStorage，价格由数据库在结算时计算 */}
          <AddToCartButton skuId={sku.id ?? ""} moq={sku.moq ?? 1} />
        </div>
      </div>
    </div>
  );
}
