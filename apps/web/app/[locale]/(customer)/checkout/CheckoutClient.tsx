"use client";

import { useActionState, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { clearCart, clearQuoteToken, getCartServerSnapshot, getCartSnapshot, getQuoteToken, subscribeCart } from "@/lib/cart/storage";
import { checkoutAction, type CheckoutActionResult } from "@/lib/order/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { FxAttribution } from "@/components/ui/FxAttribution";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatNumber } from "@/lib/i18n/format";
import { toLocal } from "@/lib/pricing/fx";
import type { Locale } from "@/lib/i18n/config";

/** rate：今日汇率（1 USD = 多少本币），下单时数据库再取最新一条锁定到订单 */
type Country = { code: string; currency: string; taxLabel: string | null; taxRate: number; rate: number | null };

const initial: CheckoutActionResult = { ok: false, error: "cart_empty" };

// 结算客户端 — 任务 T09：从 localStorage 读购物车，提交 sku_id+qty（不含价格）给 fn_create_order
export function CheckoutClient({ countries, defaultCountry }: { countries: Country[]; defaultCountry?: string | null }) {
  const t = useTranslations("cart");
  const tp = useTranslations("payment");
  const tm = useTranslations("payMethod");
  const te = useTranslations("errors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const cart = useSyncExternalStore(subscribeCart, getCartSnapshot, getCartServerSnapshot);
  const [countryCode, setCountryCode] = useState(
    defaultCountry && countries.some((c) => c.code === defaultCountry) ? defaultCountry : countries[0]?.code ?? "",
  );
  const prices = useCartPrices(cart.map((c) => c.sku_id).join(","));
  // 按报价下单：沿用报价单锁定的汇率（fn_quote_accept 会把订单汇率改成报价汇率），并默认报价国家
  const quoteToken = useSyncExternalStore(subscribeCart, getQuoteToken, () => null);
  const [quoteFx, setQuoteFx] = useState<{ country: string; currency: string; rate: number } | null>(null);
  useEffect(() => {
    if (!quoteToken || !/^[0-9a-f]{48}$/.test(quoteToken)) return;
    let alive = true;
    (async () => {
      try {
        const { data } = await createClient().rpc("fn_quote_by_token", { p_token: quoteToken });
        const q = data as { status?: string; country_code?: string | null; currency?: string | null; fx_usd_to_local?: number | null } | null;
        if (!alive || !q || q.status !== "sent" || !q.country_code || !q.currency || !(Number(q.fx_usd_to_local) > 0)) return;
        setQuoteFx({ country: q.country_code, currency: q.currency, rate: Number(q.fx_usd_to_local) });
        if (countries.some((c) => c.code === q.country_code)) setCountryCode(q.country_code);
      } catch {
        /* 取不到报价时按今日汇率预估 */
      }
    })();
    return () => { alive = false; };
  }, [quoteToken, countries]);
  const selectedCountry = countries.find((c) => c.code === countryCode);
  const estimateCountry = selectedCountry && quoteFx && quoteFx.country === selectedCountry.code && quoteFx.currency === selectedCountry.currency
    ? { ...selectedCountry, rate: quoteFx.rate }
    : selectedCountry;
  const [state, formAction, pending] = useActionState(
    (_prev: CheckoutActionResult, fd: FormData) => checkoutAction(locale, _prev, fd),
    initial,
  );

  useEffect(() => {
    if (state.ok) {
      clearCart();
      clearQuoteToken();
      router.push(`/orders/${state.orderId}`);
    }
  }, [state, router]);

  if (cart.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-xl font-medium">{t("checkoutTitle")}</h1>
        <p className="text-sm text-gray-700">{t("empty")}</p>
        <Link href="/factories" className="inline-flex min-h-touch w-fit items-center bg-ink px-6 text-sm text-paper">
          {t("browse")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-medium">{t("checkoutTitle")}</h1>

      <form action={formAction} className="flex flex-col gap-6">
        <input type="hidden" name="cart" value={JSON.stringify(cart)} />
        <QuoteTokenField />

        <section className="flex flex-col gap-4">
          <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("consignee")}</h2>
          <div className="grid gap-4 tablet:grid-cols-2">
            <Input name="name" label={t("name")} required />
            <Input name="phone" label={t("phone")} required />
            <Input name="address" label={t("address")} required />
            <Input name="city" label={t("city")} required />
            <Input name="postalCode" label={t("postalCode")} />
            <Input name="taxId" label={t("taxId")} />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="border-b border-ink pb-2 text-lg font-medium">{tm("planTitle")}</h2>
          <div className="grid gap-4 tablet:grid-cols-2">
            <Select
              name="country"
              label={tm("country")}
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              options={countries.map((c) => ({ value: c.code, label: `${c.code} (${c.currency})${c.taxRate > 0 ? ` · ${c.taxLabel ?? ""} ${Math.round(c.taxRate * 10000) / 100}%` : ""}` }))}
            />
          </div>
          <fieldset className="grid gap-2 tablet:grid-cols-3">
            <legend className="mb-2 text-sm text-gray-700">{tm("planHint")}</legend>
            {(["full", "deposit30", "deposit50"] as const).map((p, i) => (
              <label key={p} className="flex min-h-touch cursor-pointer flex-col gap-1 border border-gray-100 p-3 text-sm has-[:checked]:border-ink">
                <span className="flex items-center gap-2 font-medium">
                  <input type="radio" name="plan" value={p} defaultChecked={i === 0} />
                  {tp(`plan.${p}`)}
                </span>
                <span className="text-xs text-gray-500">{tm(`planDesc.${p}`)}</span>
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-gray-500">{tm("taxFeeHint")}</p>
        </section>

        <OrderEstimate
          goodsUsd={cart.reduce((sum, it) => sum + Math.round((prices[it.sku_id] ?? 0) * it.qty * 100) / 100, 0)}
          country={estimateCountry}
          fromQuote={estimateCountry !== selectedCountry}
          locale={locale}
        />

        {!state.ok && state.error !== "cart_empty" && (
          <p className="text-sm text-gray-700">
            {te.has(state.error) ? te(state.error) : `${t("invalidQty")}: ${state.error}`}
          </p>
        )}

        <Button type="submit" disabled={pending}>
          {t("submitOrder")}
        </Button>
      </form>
    </div>
  );
}

/** 购物车 SKU 的公开售价（与购物车页同一来源 v_public_skus；只用于预估显示，应付金额由数据库计算） */
function useCartPrices(ids: string): Record<string, number> {
  const [prices, setPrices] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    (async () => {
      try {
        const { data } = await createClient().from("v_public_skus").select("id, sell_price_usd").in("id", ids.split(","));
        if (!alive) return;
        const map: Record<string, number> = {};
        for (const s of data ?? []) if (s.id) map[s.id] = Number(s.sell_price_usd ?? 0);
        setPrices(map);
      } catch {
        /* 取不到价格时不显示预估 */
      }
    })();
    return () => { alive = false; };
  }, [ids]);
  return prices;
}

/** 预估金额：货款 + 税，按所选国家今日汇率显示本币；下单时汇率锁定，付款页金额以订单为准 */
function OrderEstimate({ goodsUsd, country, fromQuote, locale }: { goodsUsd: number; country?: Country; fromQuote: boolean; locale: Locale }) {
  const t = useTranslations("cart");
  if (!country || goodsUsd <= 0) return null;
  const taxUsd = Math.round(goodsUsd * country.taxRate * 100) / 100;
  const totalUsd = Math.round((goodsUsd + taxUsd) * 100) / 100;
  const showLocal = country.currency !== "USD" && !!country.rate;
  return (
    <section className="flex flex-col gap-2 border border-gray-100 bg-sand p-4 text-sm">
      <h2 className="font-medium">{t("estimateTitle")}</h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
        <dt className="text-gray-700">{t("goods")}</dt>
        <dd className="text-right tabular-nums">{formatMoney(goodsUsd, "USD", locale)}</dd>
        {taxUsd > 0 && (<>
          <dt className="text-gray-700">{country.taxLabel ?? "Tax"} {Math.round(country.taxRate * 10000) / 100}%</dt>
          <dd className="text-right tabular-nums">{formatMoney(taxUsd, "USD", locale)}</dd>
        </>)}
        <dt className="text-gray-700">{t("total")}</dt>
        <dd className="text-right tabular-nums">{formatMoney(totalUsd, "USD", locale)}</dd>
        {showLocal && (<>
          <dt className="font-medium">{t("totalLocal", { currency: country.currency })}</dt>
          <dd className="text-right text-base font-medium tabular-nums">{formatMoney(toLocal(totalUsd, country.currency, country.rate!), country.currency, locale)}</dd>
        </>)}
      </dl>
      {showLocal && (
        <p className="text-xs text-gray-700">{t(fromQuote ? "fxQuoteNote" : "fxLockNote", { rate: formatNumber(country.rate!, locale, 4), currency: country.currency })} <FxAttribution /></p>
      )}
    </section>
  );
}

/** 按报价下单时带上报价令牌（只在浏览器读取，避免服务端与首次渲染不一致） */
function QuoteTokenField() {
  const token = useSyncExternalStore(subscribeCart, getQuoteToken, () => null);
  return token ? <input type="hidden" name="quoteToken" value={token} /> : null;
}
