import { getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/i18n/format";
import { orderLocalAmount } from "@/lib/order/money";
import type { Locale } from "@/lib/i18n/config";

/**
 * 订单金额明细：货款、税费（按下单时国家税率快照）、付款方式手续费、合计。
 * 本币按下单时锁定的汇率折算；以 USD 为准的金额同时列出。
 */
export async function OrderTotals({ locale, currency, fx, subtotalUsd, taxUsd, taxLabel, taxRate, feeUsd }: {
  locale: Locale;
  currency: string;
  fx: number;
  subtotalUsd: number;
  taxUsd: number;
  taxLabel: string | null;
  taxRate: number;
  feeUsd: number;
}) {
  const t = await getTranslations("payMethod");
  const totalUsd = Math.round((subtotalUsd + taxUsd + feeUsd) * 100) / 100;
  const row = (label: string, usd: number, strong = false) => (
    <div className={`grid grid-cols-[1fr_auto_auto] gap-x-4 py-1 ${strong ? "border-t border-ink pt-2 font-medium" : ""}`}>
      <span className={strong ? "" : "text-gray-700"}>{label}</span>
      <span className="text-right tabular-nums">{formatMoney(orderLocalAmount(usd, currency, fx), currency, locale)}</span>
      <span className="w-28 text-right text-xs tabular-nums text-gray-500">{formatMoney(usd, "USD", locale)}</span>
    </div>
  );
  return (
    <section className="flex flex-col border border-gray-100 p-4 text-sm">
      {row(t("subtotal"), subtotalUsd)}
      {taxUsd > 0 && row(`${taxLabel ?? t("tax")} ${Math.round(taxRate * 10000) / 100}%`, taxUsd)}
      {feeUsd > 0 && row(t("fee"), feeUsd)}
      {row(t("total"), totalUsd, true)}
    </section>
  );
}
