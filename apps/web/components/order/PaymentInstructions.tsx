import { getTranslations } from "next-intl/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { formatDateTime, formatMoney } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";

type Instr = {
  provider?: string;
  order_no?: string;
  generated_at?: string;
  account?: {
    type?: string; label?: unknown; account_name?: string | null; account_no?: string | null;
    qr_image_url?: string | null; currency?: string; details?: Record<string, unknown> | null;
  };
  payments?: { kind: string; reference_code: string; amount_local: number; amount_usd: number; currency: string }[];
  extra?: { payUrl?: string; qrImageUrl?: string; externalId?: string };
};

const DETAIL_KEYS = ["bank_name", "bank_address", "swift", "branch", "beneficiary_address", "remark"] as const;

/**
 * 订单收款信息（客服审核通过时与订单一起生成，见 fn_cs_review_order）。
 * 金额与付款备注码来自数据库付款单快照；客户与客服看到的是同一份内容。
 */
export async function PaymentInstructions({ instructions, locale, kinds }: {
  instructions: unknown;
  locale: Locale;
  /** 只显示这些付款单（客户在定金确认前看不到尾款） */
  kinds?: string[];
}) {
  const t = await getTranslations("payInfo");
  const tp = await getTranslations("payment");
  const ins = (instructions ?? {}) as Instr;
  const acc = ins.account ?? {};
  const details = (acc.details ?? {}) as Record<string, unknown>;
  const qr = ins.extra?.qrImageUrl || acc.qr_image_url || null;
  const payments = (ins.payments ?? []).filter((p) => !kinds || kinds.includes(p.kind));
  const provider = (ins.provider ?? "bank").toLowerCase();

  return (
    <section className="flex flex-col gap-4 border border-ink bg-paper p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <span className="eyebrow">{provider === "xtransfer" ? "XTransfer" : t("bank")}</span>
          <h2 className="font-display text-lg">{t("title")}</h2>
        </div>
        {ins.order_no && <span className="font-mono text-xs tracking-wider text-gray-700">{ins.order_no}</span>}
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {pick(asI18n(acc.label), locale) && (<><dt className="text-gray-500">{t("accountLabel")}</dt><dd>{pick(asI18n(acc.label), locale)}</dd></>)}
        {acc.account_name && (<><dt className="text-gray-500">{tp("accountName")}</dt><dd className="select-all">{acc.account_name}</dd></>)}
        {acc.account_no && (<><dt className="text-gray-500">{tp("accountNo")}</dt><dd className="select-all font-mono tracking-wide">{acc.account_no}</dd></>)}
        {acc.currency && (<><dt className="text-gray-500">{t("currency")}</dt><dd>{acc.currency}</dd></>)}
        {DETAIL_KEYS.filter((k) => typeof details[k] === "string" && details[k]).map((k) => (
          <div key={k} className="contents"><dt className="text-gray-500">{t(`detail.${k}`)}</dt><dd className="select-all">{String(details[k])}</dd></div>
        ))}
      </dl>

      {qr && (
        // eslint-disable-next-line @next/next/no-img-element -- 收款码图片由管理员上传
        <img src={qr} alt={t("qrAlt")} className="h-48 w-48 self-start border border-gray-100 object-contain p-2" />
      )}
      {ins.extra?.payUrl && (
        <a href={ins.extra.payUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-touch items-center justify-center bg-ink px-4 text-sm text-paper">
          {t("payOnline")}
        </a>
      )}

      {payments.length > 0 && (
        <ul className="flex flex-col gap-2 border-t border-gray-100 pt-3">
          {payments.map((p) => (
            <li key={p.reference_code} className="grid grid-cols-2 gap-1 text-sm">
              <span>{tp(`kind.${p.kind}`)}</span>
              <span className="text-right font-medium tabular-nums">{formatMoney(Number(p.amount_local), p.currency, locale)}</span>
              <span className="col-span-2 text-xs text-gray-500">
                {t("reference")}: <span className="select-all font-mono text-ink">{p.reference_code}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-gray-500">{t("hint")}</p>
      {ins.generated_at && <p className="text-xs text-gray-500">{t("generatedAt")}: {formatDateTime(ins.generated_at, locale)}</p>}
    </section>
  );
}
