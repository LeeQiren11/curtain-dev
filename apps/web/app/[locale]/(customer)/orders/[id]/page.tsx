import { connection } from "next/server";
import { Link, redirect } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import TrackMap from "@/components/map/TrackMap";
import { mockShipmentTrack } from "@/lib/sites-backend/mock-shipment-track";
import { listCustomerCustomsEvents, listCustomerMockTrackWindows, listCustomerShipmentMilestones } from "@/lib/sites-backend/shipment-tracking";
import { getCustomerOrder } from "@/lib/sites-backend/orders";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireArea } from "@/lib/auth/guard";
import { asI18n } from "@/lib/i18n/pick";
import type { Locale } from "@/lib/i18n/config";
import { PaymentSection } from "./PaymentSection";

// 订单详情 — 付款凭证与出货节点。
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ proof?: string }>;
}) {
  const { locale, id } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  await connection();
  const sites = await currentSitesAccount();
  if (sites.status === "anonymous") return redirect({ href: "/login", locale: l });
  if (sites.status === "denied" || (sites.status === "signed-in" && sites.account.role !== "customer")) {
    return redirect({ href: "/403", locale: l });
  }
  if (sites.status === "signed-in") {
    const detail = await getCustomerOrder(sites.db, sites.account.userId, id);
    if (!detail) notFound();
    const [tp, tb, shipment, customs, trackWindows, customsText, pages] = await Promise.all([
      getTranslations("payment"), getTranslations("batch"),
      listCustomerShipmentMilestones(sites.db, sites.account.userId, id),
      listCustomerCustomsEvents(sites.db, sites.account.userId, id),
      listCustomerMockTrackWindows(sites.db, sites.account.userId, id),
      getTranslations("customs.node"),
      getTranslations("page"),
    ]);
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    const error = (await searchParams).proof;
    const te = await getTranslations("errors");
    const uploadError = error === "upload_too_large" || error === "upload_type_not_allowed" ? error : "unknown_error";
    const money = new Intl.NumberFormat(locale, { style: "currency", currency: detail.order.currency });
    return (
      <section className="space-y-5">
        <Link href="/orders" className="underline">{pages("orders")}</Link>
        <h1 className="text-xl font-medium">{detail.order.id}</h1>
        <p>{tp(`plan.${detail.order.plan}`)} · {money.format(detail.order.total_local)}</p>
        {error && <p role="alert">{te(uploadError)}</p>}
        <ul className="space-y-3">
          {detail.payments.map((payment) => (
            <li key={payment.id} className="space-y-1 border p-4">
              <p>{tp(`kind.${payment.kind}`)} · {money.format(payment.due_amount)}</p>
              <p>{tp(`state.${payment.state}`)}</p>
              <p>{tp("referenceCode")} · {payment.id}</p>
              {["pending", "partial", "rejected"].includes(payment.state) && (
                detail.accounts.length ? (
                  <form action="/api/sites/payment-proof" method="post" encType="multipart/form-data" className="grid gap-3 pt-3">
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="paymentId" value={payment.id} />
                    <label className="grid gap-1">{tp("bankAccount")}
                      <select name="accountId" required className="min-h-touch border px-2">
                        {detail.accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.label} · {account.account_name} · {account.account_no}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1">{tp("proofUpload")}
                      <input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required />
                      <span className="text-sm">{tp("proofHint")}</span>
                    </label>
                    <button type="submit" className="min-h-touch w-fit bg-ink px-4 text-paper">{tp("submitProof")}</button>
                  </form>
                ) : <p>{tp("noAccount")}</p>
              )}
            </li>
          ))}
        </ul>
        {customs.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-medium">{tb("customsHistory")}</h2>
            <ol className="grid gap-2 border-l pl-4">
              {customs.map((event) => {
                const iso = event.created_at.replace(" ", "T") + "Z";
                return <li key={JSON.stringify([event.batch_no, event.node])}>
                  {event.batch_no} · {customsText(event.node)} · <time dateTime={iso}>{date.format(new Date(iso))}</time>
                </li>;
              })}
            </ol>
          </section>
        )}
        {trackWindows.map((window) => {
          const points = mockShipmentTrack(window);
          const last = points.at(-1);
          if (!last) return null;
          return (
            <section key={JSON.stringify([window.batch_no, window.label_no])} className="space-y-2">
              <h2 className="font-medium">{tb("mockTrack")} · {window.label_no}</h2>
              <TrackMap points={points} />
              <time dateTime={last.recorded_at}>{date.format(new Date(last.recorded_at))}</time>
            </section>
          );
        })}
        {shipment.length > 0 && (
          <ol className="grid gap-3 border-l border-gray-300 pl-4">
            {shipment.map((event) => {
              const iso = event.created_at.replace(" ", "T") + "Z";
              return (
                <li key={JSON.stringify([event.batch_no, event.label_no, event.status])} className="space-y-1">
                  <p className="font-medium">{tb(`status.${event.status}`)}</p>
                  <p>{event.batch_no} · {event.label_no}</p>
                  <time dateTime={iso} className="text-sm text-gray-700">{date.format(new Date(iso))}</time>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    );
  }
  await requireArea(l, "customer", "/orders");
  const t = await getTranslations("order");
  const tp = await getTranslations("payment");

  const db = await createClient();
  const { data: order } = await db
    .from("orders")
    .select("id, order_no, total_usd, plan, status, payment_state, country_code, display_currency, fx_usd_to_local, created_at")
    .eq("id", id)
    .maybeSingle();

  if (!order) notFound();

  // 付款单（属于该订单，balance 只在定金确认后可见）
  const { data: payments } = await db
    .from("payments")
    .select("id, kind, amount_usd, amount_local, currency, reference_code, status, paid_amount, paid_at, proof_url, submit_note, reject_reason")
    .eq("order_id", id)
    .order("created_at");

  // 收款账户（按订单国家，启用中）
  const { data: accounts } = await db
    .from("payment_accounts")
    .select("id, type, label, account_name, account_no, currency, details")
    .eq("country_code", order.country_code)
    .eq("is_active", true);

  // 余额单只在定金（首付款）确认后才展示给客户
  const showBalance = order.payment_state !== "unpaid" && order.payment_state !== "first_review";
  const visiblePayments = (payments ?? []).filter((p) => p.kind !== "balance" || showBalance);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-medium">{order.order_no}</h1>
        <p className="text-sm text-gray-700">
          {t(`status.${order.status}`)} · {tp(`plan.${order.plan}`)} · {order.display_currency}
        </p>
        <p className="text-sm tabular-nums">{tp(`state.${order.payment_state}`)}</p>
      </div>

      <PaymentSection
        payments={visiblePayments.map((p) => ({
          id: p.id ?? "",
          kind: p.kind ?? "full",
          amount_usd: p.amount_usd ?? 0,
          amount_local: p.amount_local ?? 0,
          currency: p.currency ?? "",
          reference_code: p.reference_code ?? "",
          status: p.status ?? "pending",
          paid_amount: p.paid_amount,
          paid_at: p.paid_at,
          proof_url: p.proof_url,
          submit_note: p.submit_note,
          reject_reason: p.reject_reason,
        }))}
        accounts={(accounts ?? []).map((a) => ({
          id: a.id,
          type: a.type ?? "bank",
          label: asI18n(a.label),
          account_name: a.account_name,
          account_no: a.account_no,
          currency: a.currency ?? "",
        }))}
      />
    </div>
  );
}
