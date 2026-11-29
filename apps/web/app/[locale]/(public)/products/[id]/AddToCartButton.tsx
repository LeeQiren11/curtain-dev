"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { addToCart } from "@/lib/cart/storage";

/** 加入购物车按钮（T09）：把 sku_id + 数量写入 localStorage，跳转到购物车。价格由数据库在结算时算。 */
export function AddToCartButton({ skuId, moq }: { skuId: string; moq: number }) {
  const t = useTranslations("cart");
  const tc = useTranslations("catalog");
  const router = useRouter();
  const [qty, setQty] = useState(Math.max(1, Math.ceil(moq)));

  function add() {
    addToCart(skuId, qty);
    router.push("/cart");
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <label className="text-sm text-gray-700">{tc("moq")}</label>
        <input
          type="number"
          value={qty}
          min={Math.max(1, Math.ceil(moq))}
          step={1}
          onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
          className="min-h-touch w-24 border border-gray-300 px-2 text-sm tabular-nums"
        />
        <span className="text-xs text-gray-500">/ {t("qty")}</span>
      </div>
      <button onClick={add} className="min-h-touch inline-flex flex-1 items-center justify-center bg-ink px-6 text-sm text-paper">
        {t("checkout")}
      </button>
    </div>
  );
}
