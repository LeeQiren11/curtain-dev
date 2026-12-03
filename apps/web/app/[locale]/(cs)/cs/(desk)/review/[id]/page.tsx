import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/site/PageHero";
import { PaymentInstructions } from "@/components/order/PaymentInstructions";
import { isUsableAccount, type AccountRow } from "@/lib/payments/accounts";
import { asI18n, pick } from "@/lib/i18n/pick";
import { formatDateTime, formatMoney } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { ReviewForm } from "./ReviewForm";

// 客服审核订单详情：核对规格、数量、收货信息 → 选择收款账户生成收款信息，或驳回
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("csReview");
  const tb = await getTranslations("backoffice");
  const to = await getTranslations("order");
  const tp = await getTranslations("payment");

  const db = await createClient();
  const { data: order } = await db
    .from("orders")
    .select("id, order_no, created_at, country_code, display_currency, fx_usd_to_local, total_usd, tax_usd, tax_label, tax_rate, plan, status, payment_state, cs_review, cs_note, cs_reviewed_at, source, consignee, note, payment_instructions, recipient_code")
    .eq("id", id)
    .maybeSingle();
  if (!order) notFound();

  const { data: items } = await db.from("order_items").select("sku_id, qty, unit_price_usd, line_total_usd").eq("order_id", id);
  const skuIds = (items ?? []).map((i) => i.sku_id);
  const { data: skus } = skuIds.length
    ? await db.from("v_public_skus").select("id, sku_code, product_name, unit").in("id", skuIds)
    : { data: [] };
  const skuMap = new Map((skus ?? []).map((s) => [s.id, s]));

  const { data: accountsRaw } = await db
    .from("payment_accounts")
    .select("id, type, label, account_name, account_no, qr_image_url, currency, details, country_code")
    .eq("country_code", order.country_code)
    .eq("is_active", true);
  const accounts = (accountsRaw ?? [])
    .filter((a) => isUsableAccount(a as unknown as AccountRow))
    .map((a) => {
      const d = (a.details ?? {}) as Record<string, string>;
      return {
        id: a.id,
        label: pick(asI18n(a.label), l) || a.account_name || a.id,
        provider: d.provider ?? (a.type === "qr" ? "QR" : "bank"),
        summary: a.type === "qr" ? `${a.currency} · QR` : `${a.currency} · ${a.account_name ?? ""} · ${a.account_no ?? ""}`,
      };
    })
    .sort((a, b) => (a.provider === "xtransfer" ? -1 : 0) - (b.provider === "xtransfer" ? -1 : 0));

  const c = (order.consignee ?? {}) as Record<string, string>;
  const canReview = order.status === "pending_payment" && order.payment_state === "unpaid" && order.cs_review !== "rejected";
  const grandUsd = Number(order.total_usd) + Number(order.tax_usd ?? 0);
  const localTotal = grandUsd * Number(order.fx_usd_to_local);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { href: "/cs/review", label: t("title") }, { label: order.order_no }]}
        title={<span className="font-mono tracking-wide">{order.order_no}</span>}
        meta={`${t(`state.${order.cs_review}`)} · ${to(`status.${order.status}`)} · ${formatDateTime(order.created_at, l)}`}
      />

      <div className="grid gap-6 desktop:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-3 border border-gray-100 bg-paper p-5">
            <h2 className="text-sm font-medium">{t("items")}</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-gray-500">
                <tr><th className="py-1">SKU</th><th>{t("qty")}</th><th className="text-right">{t("lineTotal")}</th></tr>
              </thead>
              <tbody>
                {(items ?? []).map((it) => {
                  const s = skuMap.get(it.sku_id);
                  return (
                    <tr key={it.sku_id} className="border-t border-gray-100">
                      <td className="py-2">
                        <span className="block">{pick(asI18n(s?.product_name), l) || "—"}</span>
                        <span className="font-mono text-xs text-gray-500">{s?.sku_code}</span>
                      </td>
                      <td className="tabular-nums">{it.qty} {s?.unit ?? ""}</td>
                      <td className="text-right tabular-nums">{formatMoney(Number(it.line_total_usd), "USD", l)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex justify-between border-t border-ink pt-3 text-sm">
              <span>{tp(`plan.${order.plan}`)}</span>
              <span className="flex flex-col items-end tabular-nums">
                {Number(order.tax_usd ?? 0) > 0 && (
                  <span className="text-xs text-gray-500">{order.tax_label} {Math.round(Number(order.tax_rate) * 10000) / 100}%: {formatMoney(Number(order.tax_usd), "USD", l)}</span>
                )}
                <span className="font-medium">{formatMoney(grandUsd, "USD", l)}</span>
                <span className="text-xs text-gray-500">≈ {formatMoney(localTotal, order.display_currency, l)}</span>
              </span>
            </div>
          </section>

          <section className="grid gap-2 border border-gray-100 bg-paper p-5 text-sm tablet:grid-cols-2">
            <h2 className="text-sm font-medium tablet:col-span-2">{t("consignee")}</h2>
            <span className="text-gray-500">{t("name")}</span><span>{c.name ?? "—"}</span>
            <span className="text-gray-500">{t("phone")}</span><span className="tabular-nums">{c.phone ?? "—"}</span>
            <span className="text-gray-500">{t("address")}</span><span>{[c.address, c.city, c.postal_code].filter(Boolean).join(", ") || "—"}</span>
            <span className="text-gray-500">{t("country")}</span><span>{order.country_code}</span>
            <span className="text-gray-500">{t("recipientCode")}</span><span className="font-mono">{order.recipient_code}</span>
            {order.note && (<><span className="text-gray-500">{t("customerNote")}</span><span>{order.note}</span></>)}
          </section>
        </div>

        <div className="flex flex-col gap-4">
          {order.cs_review === "approved" && order.payment_instructions ? (
            <PaymentInstructions instructions={order.payment_instructions} locale={l} />
          ) : null}
          {order.cs_review === "rejected" && (
            <p className="border border-ink p-4 text-sm">■ {t("rejectedWith")}: {order.cs_note}</p>
          )}
          {canReview ? (
            <ReviewForm orderId={order.id} accounts={accounts} regenerate={order.cs_review === "approved"} />
          ) : (
            order.cs_review !== "rejected" && <p className="text-sm text-gray-700">● {t("locked")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
