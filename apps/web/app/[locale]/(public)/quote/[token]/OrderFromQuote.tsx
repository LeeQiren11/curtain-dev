"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { replaceCart, setQuoteToken } from "@/lib/cart/storage";

/** 按报价下单：用报价明细替换购物车并记下报价令牌，结算成功后订单自动关联这张报价 */
export function OrderFromQuote({ token, items }: { token: string; items: { sku_id: string; qty: number }[] }) {
  const t = useTranslations("quotePage");
  const router = useRouter();
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="min-h-touch w-fit bg-ink px-6 text-sm text-paper"
        onClick={() => { replaceCart(items); setQuoteToken(token); router.push("/checkout"); }}>
        {t("order")}
      </button>
      <span className="text-xs text-gray-500">{t("orderHint")}</span>
    </div>
  );
}
