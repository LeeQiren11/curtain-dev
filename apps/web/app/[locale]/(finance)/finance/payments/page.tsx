import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireArea } from "@/lib/auth/guard";
import { signPaymentProof } from "@/lib/storage/signed";
import type { Locale } from "@/lib/i18n/config";
import { PaymentReviewCard } from "./PaymentReviewCard";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireArea(locale as Locale, "finance", "/finance/payments");
  const t = await getTranslations("finance");
  const te = await getTranslations("errors");

  const db = await createClient();
  const { data: payments, error } = await db.from("payments")
    .select("id, kind, reference_code, amount_local, amount_usd, currency, paid_amount, actual_amount, proof_url, reviewed_by, orders!inner(order_no)")
    .eq("status", "submitted")
    .order("submitted_at", { ascending: true })
    .order("id");

  const items = await Promise.all((payments ?? []).map(async (p) => ({
    id: p.id,
    orderNo: p.orders.order_no,
    kind: p.kind,
    referenceCode: p.reference_code,
    amountLocal: p.amount_local,
    amountUsd: p.amount_usd,
    currency: p.currency,
    customerPaid: p.paid_amount,
    actualAmount: p.actual_amount,
    proofUrl: p.proof_url ? await signPaymentProof(p.proof_url).catch(() => null) : null,
    proofUploaded: Boolean(p.proof_url),
    staged: p.reviewed_by !== null,
  })));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="border-b border-ink pb-2 text-xl font-medium">{t("title")}</h1>
      {error ? <p role="alert">{te("unknown_error")}</p> : !items.length ? (
        <p className="text-sm text-gray-700">{t("empty")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((p) => <PaymentReviewCard key={p.id} payment={p} isAdmin={session.role === "admin"} />)}
        </div>
      )}
    </div>
  );
}
