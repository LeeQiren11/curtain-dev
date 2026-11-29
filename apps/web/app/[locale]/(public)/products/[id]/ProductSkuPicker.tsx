"use client";

import { useRouter } from "@/lib/i18n/navigation";
import { pick, type I18nText } from "@/lib/i18n/pick";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/lib/i18n/config";

type Sku = {
  id: string;
  sku_code: string;
  color: I18nText;
  width_cm: number | null;
  weight_gsm: number | null;
};

/**
 * 产品详情页的 SKU 选择（T07）。同产品的多个 SKU 以「点 + 线」样式展示，
 * 选择后跳转到该 SKU 的详情路由 /products/[id]。
 */
export function ProductSkuPicker({ skus, currentId }: { productId: string; skus: Sku[]; currentId: string }) {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const t = useTranslations("catalog");

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm text-gray-700">{t("sku")}</span>
      <div className="flex flex-wrap gap-2">
        {skus.map((s) => {
          const active = s.id === currentId;
          const label = [s.color ? pick(s.color, locale) : null, s.width_cm ? `${s.width_cm}${t("cm")}` : null]
            .filter(Boolean)
            .join(" · ");
          return (
            <button
              key={s.id}
              onClick={() => router.replace(`/products/${s.id}`)}
              aria-pressed={active}
              className={`min-h-touch border px-3 text-sm ${
                active ? "border-ink bg-ink text-paper" : "border-gray-300 text-ink hover:bg-gray-50"
              }`}
            >
              {label || s.sku_code}
            </button>
          );
        })}
      </div>
    </div>
  );
}
