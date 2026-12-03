import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";
import { reconcilePayments } from "@/lib/finance/payment-summary";

// 订单对账 — 任务 T11（11.4）。只读展示已确认的实收、未收和付款状态。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  await requireArea(l, "finance");
  const t = await getTranslations("finance");
  const to = await getTranslations("order");
  const tc = await getTranslations("common");
  const te = await getTranslations("errors");
  const db = await createClient();
  const { data: orders, error } = await db
    .from("orders")
    .select("id, order_no, total_usd, tax_usd, display_currency, payment_state, status, payments(amount_local, actual_amount, status, reviewed_by)")
    .order("created_at", { ascending: false })
    .order("id");

  const fmt = (amount: number, currency: string) => {
    const decimals = currency === "VND" || currency === "IDR" ? 0 : 2;
    return `${amount.toFixed(decimals)} ${currency}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <h1 className="border-b border-ink pb-2 text-xl font-medium">{t("ordersTitle")}</h1>
      {error ? (
        <p role="alert">{te("unknown_error")}</p>
      ) : !orders?.length ? (
        <p className="text-sm text-gray-700">{tc("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-gray-700">
                <th className="py-2 pr-4 font-medium">{t("orderNo")}</th>
                <th className="py-2 pr-4 font-medium">{t("total")}</th>
                <th className="py-2 pr-4 font-medium">{t("received")}</th>
                <th className="py-2 pr-4 font-medium">{t("unreceived")}</th>
                <th className="py-2 font-medium">{t("status")}</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const summary = reconcilePayments(o.payments);
                return (
                  <tr key={o.id} className="border-b border-gray-100">
                    <td className="py-2 pr-4 tabular-nums">{o.order_no}</td>
                    <td className="py-2 pr-4 tabular-nums">{(Number(o.total_usd) + Number(o.tax_usd ?? 0)).toFixed(2)} USD</td>
                    <td className="py-2 pr-4 tabular-nums">{summary ? fmt(summary.received, o.display_currency) : "—"}</td>
                    <td className="py-2 pr-4 tabular-nums">{summary ? fmt(summary.outstanding, o.display_currency) : "—"}</td>
                    <td className="py-2 text-gray-700">
                      {to(`state.${o.payment_state}`)} · {to(`status.${o.status}`)}
                      {o.payments.some((p) => p.status === "submitted" && p.reviewed_by !== null) && <div>{t("secondReview")}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
