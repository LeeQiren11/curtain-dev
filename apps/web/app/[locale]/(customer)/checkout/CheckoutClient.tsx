"use client";

import { useActionState, useEffect, useSyncExternalStore } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { clearCart, clearQuoteToken, getCartServerSnapshot, getCartSnapshot, getQuoteToken, subscribeCart } from "@/lib/cart/storage";
import { checkoutAction, type CheckoutActionResult } from "@/lib/order/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { Locale } from "@/lib/i18n/config";

type Country = { code: string; currency: string };

const initial: CheckoutActionResult = { ok: false, error: "cart_empty" };

// 结算客户端 — 任务 T09：从 localStorage 读购物车，提交 sku_id+qty（不含价格）给 fn_create_order
export function CheckoutClient({ countries }: { countries: Country[] }) {
  const t = useTranslations("cart");
  const tp = useTranslations("payment");
  const te = useTranslations("errors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const cart = useSyncExternalStore(subscribeCart, getCartSnapshot, getCartServerSnapshot);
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
          <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("plan")}</h2>
          <div className="grid gap-4 tablet:grid-cols-2">
            <Select
              name="country"
              label={t("plan")}
              options={countries.map((c) => ({ value: c.code, label: `${c.code} (${c.currency})` }))}
            />
            <Select
              name="plan"
              label={tp("plan.full")}
              options={[
                { value: "full", label: tp("plan.full") },
                { value: "deposit30", label: tp("plan.deposit30") },
                { value: "deposit50", label: tp("plan.deposit50") },
              ]}
            />
          </div>
        </section>

        {!state.ok && state.error !== "cart_empty" && (
          <p className="text-sm text-gray-700">
            {state.error === "country_no_payment_account" ? te("country_no_payment_account") : `${t("invalidQty")}: ${state.error}`}
          </p>
        )}

        <Button type="submit" disabled={pending}>
          {t("submitOrder")}
        </Button>
      </form>
    </div>
  );
}

/** 按报价下单时带上报价令牌（只在浏览器读取，避免服务端与首次渲染不一致） */
function QuoteTokenField() {
  const token = useSyncExternalStore(subscribeCart, getQuoteToken, () => null);
  return token ? <input type="hidden" name="quoteToken" value={token} /> : null;
}
