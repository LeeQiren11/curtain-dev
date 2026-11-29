import { getTranslations } from "next-intl/server";
import { listReviewQueue } from "@/lib/sites-backend/payment-review";
import type { CatalogDatabase } from "@/lib/sites-backend/catalog";
import type { Locale } from "@/lib/i18n/config";
import { savePaymentReview } from "./actions";

export async function FinanceQueue({ db, actorId, locale, feedback }: {
  db: CatalogDatabase; actorId: string; locale: Locale; feedback?: string;
}) {
  const [payments, t, te, common] = await Promise.all([
    listReviewQueue(db, actorId), getTranslations("finance"), getTranslations("errors"), getTranslations("common"),
  ]);
  const action = savePaymentReview.bind(null, locale);
  return (
    <section className="space-y-4 border-t pt-6">
      <h2 className="text-lg font-medium">{t("title")}</h2>
      {feedback === "error" && <p role="alert">{te("unknown_error")}</p>}
      {feedback === "ok" && <p role="status">{common("reviewSaved")}</p>}
      {!payments.length && <p>{t("empty")}</p>}
      {payments.map((payment) => {
        const money = new Intl.NumberFormat(locale, { style: "currency", currency: payment.currency });
        return (
          <form action={action} key={payment.id} className="grid gap-3 border p-4">
            <input type="hidden" name="paymentId" value={payment.id} />
            <p>{payment.id}</p>
            <p>{money.format(payment.due_amount)}</p>
            <a className="min-h-touch underline" href={`/api/sites/payment-proof/${payment.id}`}>{t("viewProof")}</a>
            {payment.finance_amount !== null && <p>{t("secondReview")} · {payment.review_note}</p>}
            <label className="grid gap-1">{t("actualAmount")}
              <input name="amount" type="number" min={payment.received_amount} max={90000000000000} step={1}
                defaultValue={payment.finance_amount ?? payment.due_amount}
                readOnly={payment.finance_amount !== null} className="min-h-touch border px-2" />
            </label>
            <label className="grid gap-1">{t("fxNote")}
              <textarea name="note" maxLength={1000} defaultValue={payment.review_note ?? ""} className="min-h-touch border px-2" />
            </label>
            <div className="flex flex-wrap gap-3">
              <button name="decision" value="approve" className="min-h-touch bg-ink px-4 text-paper">{t("approve")}</button>
              <button name="decision" value="reject" formNoValidate className="min-h-touch border px-4">{t("reject")}</button>
            </div>
          </form>
        );
      })}
    </section>
  );
}
