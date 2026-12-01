/**
 * 工厂端产品提交（T07A）：把表单输入整理成 fn_factory_submit_product 的参数。
 *
 * 纯函数，不依赖 Supabase，便于单测。校验规则与数据库函数保持一致，
 * 失败时返回同样的错误码（如 name_zh_required），界面据此显示本地化文案，
 * 避免"前端说成功、数据库抛异常"的两套说法。
 */
import type { Json } from "@/lib/supabase/database.types";

export const PRODUCT_CATEGORIES = ["curtain", "sheer", "sofa"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

/** 内容语言的顺序固定：zh 必填，其余缺省回退英文（手册 7.3）。 */
export const CONTENT_LOCALES = ["zh", "en", "vi", "id"] as const;
export type ContentLocale = (typeof CONTENT_LOCALES)[number];

export type I18nText = Partial<Record<ContentLocale, string>>;

export type SkuInput = {
  id?: string;
  skuCode: string;
  color: I18nText;
  widthCm: number | null;
  weightGsm: number | null;
  moq: number;
  unit: string;
  leadTimeDays: number | null;
  images: string[];
  factoryPriceCny: number;
};

export type ProductInput = {
  productId?: string;
  category: string;
  name: I18nText;
  description: I18nText;
  coverUrl: string | null;
  skus: SkuInput[];
};

export type ProductErrorCode =
  | "category_required"
  | "name_zh_required"
  | "sku_required"
  | "sku_code_required"
  | "moq_invalid"
  | "factory_price_invalid";

export type ProductArgs = {
  p_product_id: string | null;
  p_category: string;
  p_name: Record<string, string>;
  p_description: Record<string, string>;
  p_cover_url: string | null;
  p_skus: Json[];
};

export type BuildResult = { ok: true; args: ProductArgs } | { ok: false; error: ProductErrorCode };

/** 去掉空串，避免把空语言写进 jsonb（否则前端会显示空白而不是回退英文）。 */
function compactText(text: I18nText | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!text) return out;
  for (const locale of CONTENT_LOCALES) {
    const value = (text[locale] ?? "").trim();
    if (value) out[locale] = value;
  }
  return out;
}

function positive(value: number | null | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function buildProductArgs(input: ProductInput): BuildResult {
  const category = input.category.trim();
  if (!category) return { ok: false, error: "category_required" };

  const name = compactText(input.name);
  if (!name.zh) return { ok: false, error: "name_zh_required" };

  if (!Array.isArray(input.skus) || input.skus.length === 0) return { ok: false, error: "sku_required" };

  const skus: Json[] = [];
  for (const sku of input.skus) {
    const skuCode = sku.skuCode.trim();
    if (!skuCode) return { ok: false, error: "sku_code_required" };
    if (!positive(sku.moq)) return { ok: false, error: "moq_invalid" };
    if (!positive(sku.factoryPriceCny)) return { ok: false, error: "factory_price_invalid" };

    skus.push({
      ...(sku.id ? { id: sku.id } : {}),
      sku_code: skuCode,
      color: compactText(sku.color),
      width_cm: sku.widthCm ?? null,
      weight_gsm: sku.weightGsm ?? null,
      moq: sku.moq,
      unit: sku.unit.trim() || "meter",
      lead_time_days: sku.leadTimeDays ?? null,
      images: sku.images.filter((src) => src.trim().length > 0),
      factory_price_cny: sku.factoryPriceCny,
    });
  }

  return {
    ok: true,
    args: {
      p_product_id: input.productId ?? null,
      p_category: category,
      p_name: name,
      p_description: compactText(input.description),
      p_cover_url: input.coverUrl?.trim() || null,
      p_skus: skus,
    },
  };
}

/** 产品状态 → 设计系统的点状态（10.4）：状态不靠颜色。 */
export function productTone(status: string): "done" | "active" | "todo" | "alert" {
  if (status === "published") return "done";
  if (status === "pending_review") return "active";
  if (status === "hidden") return "alert";
  return "todo";
}
