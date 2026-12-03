"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { asI18n, pick } from "@/lib/i18n/pick";
import type { Locale } from "@/lib/i18n/config";

export type PickSku = {
  id: string;
  sku_code: string;
  product_name: unknown;
  color: unknown;
  sell_price_usd: number;
  moq: number;
  unit: string | null;
  factory_code: string | null;
  image: string | null;
};
export type Line = { sku_id: string; qty: number };

/**
 * 选 SKU + 填数量（报价与代客下单共用）。单价只用于预览，提交的只有 sku_id 与数量，
 * 最终金额由数据库按当前售价计算（客服不能改价，12.6）。
 */
export function LineItems({ skus, lines, onChange }: { skus: PickSku[]; lines: Line[]; onChange: (l: Line[]) => void }) {
  const t = useTranslations("csTools");
  const locale = useLocale() as Locale;
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(skus.map((s) => [s.id, s])), [skus]);
  const name = (s: PickSku) => pick(asI18n(s.product_name), locale);
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    return skus
      .filter((s) => !lines.some((l) => l.sku_id === s.id))
      .filter((s) => `${s.sku_code} ${name(s)} ${pick(asI18n(s.color), locale)} ${s.factory_code ?? ""}`.toLowerCase().includes(k))
      .slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- name 只依赖 locale
  }, [q, skus, lines, locale]);
  const total = lines.reduce((a, l) => a + (byId.get(l.sku_id)?.sell_price_usd ?? 0) * l.qty, 0);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-gray-700">{t("searchSku")}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchSkuPlaceholder")}
          className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
      </label>
      {hits.length > 0 && (
        <ul className="flex max-h-64 flex-col divide-y divide-gray-100 overflow-y-auto border border-gray-200 bg-paper">
          {hits.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => { onChange([...lines, { sku_id: s.id, qty: s.moq }]); setQ(""); }}
                className="flex w-full items-center gap-3 p-2 text-left text-sm hover:bg-sand">
                {/* eslint-disable-next-line @next/next/no-img-element -- 公开产品图 */}
                {s.image ? <img src={s.image} alt="" className="h-10 w-10 object-cover" /> : <span className="h-10 w-10 bg-sand" />}
                <span className="flex flex-1 flex-col">
                  <span>{s.sku_code} · {name(s)}</span>
                  <span className="text-xs text-gray-500">{s.factory_code} · {t("moq")} {s.moq} {s.unit ?? ""} · ${s.sell_price_usd}</span>
                </span>
                <span className="text-xs">＋</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {lines.length === 0 ? <p className="text-sm text-gray-500">{t("noLines")}</p> : (
        <div className="overflow-x-auto border border-gray-200 bg-paper">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-gray-50 text-left text-gray-500">
              <tr><th className="p-2 font-normal">SKU</th><th className="p-2 text-right font-normal">{t("unitPrice")}</th><th className="p-2 font-normal">{t("qty")}</th><th className="p-2 text-right font-normal">{t("lineTotal")}</th><th className="p-2" /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {lines.map((l, i) => {
                const s = byId.get(l.sku_id);
                const low = s && l.qty < s.moq;
                return (
                  <tr key={l.sku_id}>
                    <td className="p-2">{s ? `${s.sku_code} · ${name(s)}` : l.sku_id}</td>
                    <td className="p-2 text-right tabular-nums">${s?.sell_price_usd ?? "—"}</td>
                    <td className="p-2">
                      <input type="number" min={s?.moq ?? 1} step="0.01" value={l.qty} aria-label={t("qty")}
                        onChange={(e) => onChange(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) } : x)))}
                        className="w-24 border border-gray-300 px-2 py-1 tabular-nums" /> {s?.unit ?? ""}
                      {low && <span className="block text-xs text-[#b42318]">{t("belowMoq", { moq: s.moq })}</span>}
                    </td>
                    <td className="p-2 text-right tabular-nums">${((s?.sell_price_usd ?? 0) * l.qty).toFixed(2)}</td>
                    <td className="p-2 text-right"><button type="button" onClick={() => onChange(lines.filter((_, j) => j !== i))} className="text-xs underline">{t("remove")}</button></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr className="border-t border-gray-200"><td className="p-2" colSpan={3}>{t("estimate")}</td><td className="p-2 text-right font-medium tabular-nums">${total.toFixed(2)}</td><td /></tr></tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
