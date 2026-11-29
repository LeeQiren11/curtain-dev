import { useLocale, useTranslations } from "next-intl";
import { formatMoney } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { displayUsd, referenceLocal } from "@/lib/pricing/reference";

/**
 * 价格标签（10.5、1.4）：USD 含税售价 + 可选本币参考价，始终带“含税 / Tax included”。
 * 只负责展示；金额来源必须是 v_public_skus.sell_price_usd 或订单快照，不在前端计算应付金额。
 */
export function PriceTag({ usd, local, unit }: {
  usd: number;
  local?: { currency: string; usdToLocal: number };
  unit?: string;
}) {
  const t = useTranslations("common");
  const locale = useLocale() as Locale;
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline gap-2">
        <span className="text-lg font-medium tabular-nums text-ink">{formatMoney(displayUsd(usd), "USD", locale)}</span>
        {unit && <span className="text-xs text-gray-700">/ {unit}</span>}
        <span className="rounded-field border border-gray-300 px-1.5 text-xs text-gray-700">{t("taxIncluded")}</span>
      </div>
      {local && (
        <span className="text-xs tabular-nums text-gray-700">
          ≈ {formatMoney(referenceLocal(usd, local.usdToLocal), local.currency, locale)} · {t("referencePrice")}
        </span>
      )}
    </div>
  );
}
