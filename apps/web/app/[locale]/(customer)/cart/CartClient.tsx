"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { getCartServerSnapshot, getCartSnapshot, removeFromCart, setQty, subscribeCart } from "@/lib/cart/storage";
import { asI18n, pick } from "@/lib/i18n/pick";
import { PriceTag } from "@/components/ui/PriceTag";
import { FxAttribution } from "@/components/ui/FxAttribution";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatMoney, formatNumber } from "@/lib/i18n/format";
import { toLocal } from "@/lib/pricing/fx";
import type { Locale } from "@/lib/i18n/config";

type Sku = {
  id: string;
  sku_code: string;
  product_name: Record<string, string> | null;
  sell_price_usd: number;
  moq: number;
  unit: string | null;
  factory_code: string | null;
  images: string[] | null;
};

// 购物车客户端逻辑 — 任务 T09：localStorage 存 sku_id+qty（useSyncExternalStore 订阅），价格实时从 v_public_skus 读取
export function CartClient({ local }: { local?: { currency: string; usdToLocal: number } | null }) {
  const t = useTranslations("cart");
  const locale = useLocale() as Locale;
  const items = useSyncExternalStore(subscribeCart, getCartSnapshot, getCartServerSnapshot);
  const [skus, setSkus] = useState<Record<string, Sku>>({});

  useEffect(() => {
    if (items.length === 0) return;
    let alive = true;
    (async () => {
      try {
        const db = createClient();
        const { data } = await db
          .from("v_public_skus")
          .select("id, sku_code, product_name, sell_price_usd, moq, unit, factory_code, images")
          .in("id", items.map((x) => x.sku_id));
        if (!alive) return;
        const map: Record<string, Sku> = {};
        for (const s of (data ?? []) as Sku[]) map[s.id] = s;
        setSkus(map);
      } catch {
        /* 查询失败则只显示本地购物车条目 */
      }
    })();
    return () => {
      alive = false;
    };
  }, [items]);

  const total = items.reduce((sum, it) => sum + (skus[it.sku_id]?.sell_price_usd ?? 0) * it.qty, 0);

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-xl font-medium">{t("title")}</h1>
        <EmptyState title={t("empty")} />
        <Link href="/factories" className="inline-flex min-h-touch w-fit items-center bg-ink px-6 text-sm text-paper">
          {t("browse")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-medium">{t("title")}</h1>
      <div className="flex flex-col gap-4">
        {items.map((it) => {
          const s = skus[it.sku_id];
          if (!s) return null;
          return (
            <div key={it.sku_id} className="flex items-center gap-4 border-b border-gray-100 py-4">
              <div className="h-20 w-16 flex-shrink-0 bg-gray-100">
                {s.images?.[0] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.images[0]} alt="" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <Link href={`/products/${s.id}`} className="text-base font-medium">{pick(asI18n(s.product_name), locale)}</Link>
                <span className="text-xs text-gray-700">{s.sku_code}</span>
                <PriceTag usd={s.sell_price_usd} unit={s.unit ?? undefined} local={local ?? undefined} />
                {it.qty < s.moq && <span className="text-xs text-gray-700">{t("moqHint", { moq: s.moq })}</span>}
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={it.qty}
                    min={1}
                    step={1}
                    onChange={(e) => setQty(it.sku_id, Number(e.target.value) || 1)}
                    className="w-20 border border-gray-300 px-2 text-sm tabular-nums"
                  />
                  <button onClick={() => removeFromCart(it.sku_id)} className="min-h-touch px-2 text-sm text-gray-700">
                    {t("remove")}
                  </button>
                </div>
                <span className="text-sm tabular-nums">{t("subtotal")}: {(s.sell_price_usd * it.qty).toFixed(2)} USD</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink py-4">
        <span className="flex flex-col gap-0.5">
          <span className="text-base font-medium tabular-nums">
            {t("total")}: {local ? formatMoney(toLocal(total, local.currency, local.usdToLocal), local.currency, locale) : `${total.toFixed(2)} USD`}
          </span>
          {local && (
            <span className="text-xs text-gray-700 tabular-nums">
              {total.toFixed(2)} USD · {t("fxNote", { rate: formatNumber(local.usdToLocal, locale, 4), currency: local.currency })} · <FxAttribution />
            </span>
          )}
        </span>
        <Link href="/checkout" className="inline-flex min-h-touch items-center bg-ink px-6 text-sm text-paper">
          {t("checkout")}
        </Link>
      </div>
    </div>
  );
}
