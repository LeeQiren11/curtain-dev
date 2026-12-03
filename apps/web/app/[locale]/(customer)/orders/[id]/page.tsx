import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isUsableAccount, type AccountRow } from "@/lib/payments/accounts";
import { requireArea } from "@/lib/auth/guard";
import { requireStageAOpen } from "@/lib/stage/guard";
import { asI18n } from "@/lib/i18n/pick";
import type { Locale } from "@/lib/i18n/config";
import { PaymentSection } from "./PaymentSection";
import { PageHeader } from "@/components/site/PageHero";
import { PaymentInstructions } from "@/components/order/PaymentInstructions";
import { OrderProgress } from "@/components/order/OrderProgress";
import { OrderTotals } from "@/components/order/OrderTotals";
import { availableMethods, loadGatewayConfigs } from "@/lib/payments/gateways";
import type { MethodOption } from "./PaymentSection";
import { ParcelTracking } from "@/components/order/ParcelTracking";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { confirmReceivedAction } from "@/lib/order/complete-actions";

// 订单详情 — 任务 T10（付款与凭证）+ T15（物流节点、包裹 GPS 位置、确认收货）。
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ pay?: string }>;
}) {
  const { locale, id } = await params;
  const { pay } = await searchParams;
  const l = locale as Locale;
  setRequestLocale(locale);
  requireStageAOpen(locale);
  await requireArea(l, "customer", "/orders");
  const t = await getTranslations("order");
  const tp = await getTranslations("payment");
  const tship = await getTranslations("shipment");
  const ts = await getTranslations("site");
  const tr = await getTranslations("csReview");

  const db = await createClient();
  const { data: order } = await db
    .from("orders")
    .select("id, order_no, total_usd, plan, status, payment_state, country_code, display_currency, fx_usd_to_local, created_at, cs_review, cs_note, payment_instructions, cancel_reason, tax_label, tax_rate, tax_usd")
    .eq("id", id)
    .maybeSingle();

  if (!order) notFound();

  // 付款单（属于该订单，balance 只在定金确认后可见）
  const { data: payments } = await db
    .from("payments")
    .select("id, kind, amount_usd, amount_local, currency, reference_code, status, paid_amount, paid_at, proof_url, submit_note, reject_reason, tax_usd, method, method_fee_usd, actual_amount")
    .eq("order_id", id)
    .order("created_at");

  // 收款账户（按订单国家，启用中，且必须是真实账户——占位账户不给客户看）
  const { data: accountsRaw } = await db
    .from("payment_accounts")
    .select("id, type, label, account_name, account_no, currency, details, qr_image_url, country_code")
    .eq("country_code", order.country_code)
    .eq("is_active", true);
  // 收款账户：客服审核通过后，只用审核时为本订单生成的那个账户（与收款信息一致）
  const instrAccountId = ((order.payment_instructions ?? {}) as { account?: { id?: string } }).account?.id;
  const usable = (accountsRaw ?? []).filter((a) => isUsableAccount(a as unknown as AccountRow));
  const accounts = order.cs_review === "approved"
    ? (usable.some((a) => a.id === instrAccountId) ? usable.filter((a) => a.id === instrAccountId) : usable)
    : [];

  // 物流进度（人工登记，替代 GPS）
  const { data: events } = await db
    .from("shipment_events")
    .select("node, occurred_at, note")
    .eq("order_id", id)
    .order("occurred_at", { ascending: true });

  // 余额单只在定金（首付款）确认后才展示给客户
  const showBalance = order.payment_state !== "unpaid" && order.payment_state !== "first_review";
  const visiblePayments = (payments ?? []).filter((p) => p.kind !== "balance" || showBalance);

  const visibleKinds = visiblePayments.map((p) => p.kind ?? "");

  // 付款方式：银行转账（有收款账户时）+ 后台已配置好的在线方式；手续费来自 payment_method_fees
  const { data: feeRows } = await db.from("payment_method_fees").select("method, fee_percent, fee_fixed_usd, sort").order("sort");
  const fees = new Map((feeRows ?? []).map((f: { method: string; fee_percent: number; fee_fixed_usd: number }) => [f.method, f]));
  let online: string[] = [];
  const chargeOf = new Map<string, "local" | "USD">();
  if (order.cs_review === "approved") {
    try {
      const avail = availableMethods(await loadGatewayConfigs(), order.country_code);
      for (const [m, cfg] of avail) chargeOf.set(m, cfg.chargeCurrency);
      online = [...avail.keys()];
    } catch {
      online = []; // 服务端密钥未配置时只提供银行转账
    }
  }
  const methodOrder = (feeRows ?? []).map((f: { method: string }) => f.method);
  const methods: MethodOption[] = [...online, ...(accounts.length > 0 ? ["bank_transfer"] : [])]
    .sort((a, b) => methodOrder.indexOf(a) - methodOrder.indexOf(b))
    .map((m) => ({
      method: m,
      online: m !== "bank_transfer",
      feePercent: Number(fees.get(m)?.fee_percent ?? 0),
      feeFixedUsd: Number(fees.get(m)?.fee_fixed_usd ?? 0),
      chargeCurrency: chargeOf.get(m) ?? "local",
    }));

  // 收款信息里的金额以付款单当前金额为准（选择付款方式后手续费会改变应付金额）
  const liveInstructions = order.payment_instructions && typeof order.payment_instructions === "object"
    ? { ...(order.payment_instructions as Record<string, unknown>),
        payments: visiblePayments.map((p) => ({ kind: p.kind, reference_code: p.reference_code, amount_local: p.amount_local, amount_usd: p.amount_usd, currency: p.currency })) }
    : order.payment_instructions;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ href: "/", label: ts("nav.home") }, { href: "/orders", label: t("ordersTitle") }, { label: order.order_no }]}
        title={<span className="font-mono tracking-wide">{order.order_no}</span>}
        meta={<>{t(`status.${order.status}`)} · {tp(`plan.${order.plan}`)} · {order.display_currency} · <span className="tabular-nums">{tp(`state.${order.payment_state}`)}</span></>}
      />

      <OrderTotals locale={l} currency={order.display_currency} fx={Number(order.fx_usd_to_local)}
        subtotalUsd={Number(order.total_usd)} taxUsd={Number(order.tax_usd ?? 0)} taxLabel={order.tax_label} taxRate={Number(order.tax_rate ?? 0)}
        feeUsd={(payments ?? []).reduce((s, p) => s + Number(p.method_fee_usd ?? 0), 0)} />

      <OrderProgress status={order.status} paymentState={order.payment_state} csReview={order.cs_review} />

      {order.cs_review === "pending" && order.status === "pending_payment" && (
        <p className="border border-gray-100 bg-sand p-4 text-sm">◐ {tr("customerPending")}</p>
      )}
      {order.cs_review === "rejected" && (
        <p className="border border-ink p-4 text-sm">■ {tr("customerRejected")}{order.cs_note ? `：${order.cs_note}` : ""}</p>
      )}
      {order.cs_review === "approved" && order.payment_instructions && (
        <PaymentInstructions instructions={liveInstructions} locale={l} kinds={visibleKinds} />
      )}

      {events && events.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="border-b border-ink pb-2 text-lg font-medium">{tship("title")}</h2>
          <ol className="flex flex-col gap-3 border-l border-gray-300 pl-4">
            {events.map((e, i) => (
              <li key={i} className="flex flex-col gap-0.5">
                <span className="text-sm">{tship(`node.${e.node}`)}</span>
                <span className="text-xs text-gray-500 tabular-nums">
                  {new Date(e.occurred_at).toLocaleString()}
                </span>
                {e.note && <span className="text-xs text-gray-600">{e.note}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <ParcelTracking orderId={order.id} locale={locale} />

      {order.status === "delivered" && (
        <section className="flex flex-col gap-2 border border-gray-100 bg-sand p-4">
          <p className="text-sm">{t("confirmHint")}</p>
          <AdminForm action={confirmReceivedAction} submitLabel={t("confirmReceived")} confirmText={t("confirmReceivedText")}>
            <input type="hidden" name="orderId" value={order.id} />
          </AdminForm>
        </section>
      )}

      {order.cs_review === "approved" && <PaymentSection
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
          tax_usd: Number(p.tax_usd ?? 0),
          method: p.method ?? null,
          method_fee_usd: Number(p.method_fee_usd ?? 0),
          actual_amount: Number(p.actual_amount ?? 0),
        }))}
        methods={methods}
        fx={Number(order.fx_usd_to_local)}
        flash={pay === "return" || pay === "cancel" ? pay : null}
        accounts={(accounts ?? []).map((a) => ({
          id: a.id,
          type: a.type ?? "bank",
          label: asI18n(a.label),
          account_name: a.account_name,
          account_no: a.account_no,
          currency: a.currency ?? "",
        }))}
      />}
    </div>
  );
}
