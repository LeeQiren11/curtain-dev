"use client";

import { useActionState, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { submitPaymentAction, type SubmitPaymentResult } from "@/lib/order/payment-actions";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { asI18n, pick, type I18nText } from "@/lib/i18n/pick";
import type { Locale } from "@/lib/i18n/config";

type Payment = {
  id: string;
  kind: string;
  amount_usd: number;
  amount_local: number;
  currency: string;
  reference_code: string;
  status: string;
  paid_amount: number | null;
  paid_at: string | null;
  proof_url: string | null;
  submit_note: string | null;
  reject_reason: string | null;
};

type Account = {
  id: string;
  type: string;
  label: I18nText;
  account_name: string | null;
  account_no: string | null;
  currency: string;
};

const initial: SubmitPaymentResult = { ok: true };

// 付款区块（T10）：展示收款账户 + 备注码 + 凭证上传 + 提交（调 fn_submit_payment）
export function PaymentSection({ payments, accounts }: {
  payments: Payment[];
  accounts: Account[];
}) {
  const t = useTranslations("payment");

  return (
    <section className="flex flex-col gap-6">
      <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("bankAccount")}</h2>

      {accounts.length === 0 && <p className="text-sm text-gray-700">{t("noAccount")}</p>}

      <div className="flex flex-col gap-4">
        {payments.map((p) => (
          <PaymentCard key={p.id} payment={p} accounts={accounts} />
        ))}
      </div>
    </section>
  );
}

function PaymentCard({ payment, accounts }: { payment: Payment; accounts: Account[] }) {
  const t = useTranslations("payment");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const [state, formAction, pending] = useActionState(submitPaymentAction, initial);
  const [file, setFile] = useState<{ url: string; hash: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const canSubmit = payment.status === "pending" || payment.status === "rejected" || payment.status === "partial";

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("purpose", "paymentProofs");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) {
        setUploadError(tc("unknown_error"));
        return;
      }
      const json = (await res.json()) as { path: string; hash: string };
      setFile({ url: json.path, hash: json.hash });
    } catch {
      setUploadError(tc("unknown_error"));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border border-gray-100 p-4">
      <div className="flex items-center justify-between">
        <span className="text-base font-medium">{t(`kind.${payment.kind}`)}</span>
        <span className="text-sm text-gray-700">{t(`state.${payment.status}`)}</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-gray-700">{t("amountUsd")}</dt>
        <dd className="tabular-nums">{(payment.amount_usd ?? 0).toFixed(2)} USD</dd>
        <dt className="text-gray-700">{t("amountLocal")}</dt>
        <dd className="tabular-nums">{(payment.amount_local ?? 0).toFixed(0)} {payment.currency}</dd>
        <dt className="text-gray-700">{t("referenceCode")}</dt>
        <dd className="tabular-nums">{payment.reference_code}</dd>
      </dl>

      {payment.reject_reason && (
        <p className="text-sm text-gray-700">{payment.reject_reason}</p>
      )}

      {payment.proof_url && (
        <p className="text-xs text-gray-500">{t("proofUpload")} ✓</p>
      )}

      {canSubmit && (
        <form action={formAction} className="flex flex-col gap-3 border-t border-gray-100 pt-3">
          <input type="hidden" name="paymentId" value={payment.id} />

          {/* 收款账户选择 */}
          {accounts.length > 0 && (
            <Select
              name="accountId"
              label={t("bankAccount")}
              options={accounts.map((a) => ({
                value: a.id,
                label: [pick(asI18n(a.label), locale), a.account_name, a.account_no].filter(Boolean).join(" · "),
              }))}
            />
          )}

          {/* 凭证上传 */}
          <div className="flex flex-col gap-1">
            <label className="text-sm text-gray-700">{t("proofUpload")}</label>
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={handleFile} className="text-sm" />
            {uploading && <span className="text-xs text-gray-500">{tc("loading")}</span>}
            {uploadError && <span className="text-xs text-gray-700">{uploadError}</span>}
            <span className="text-xs text-gray-500">{t("proofHint")}</span>
          </div>
          {file && (
            <>
              <input type="hidden" name="proofUrl" value={file.url} />
              <input type="hidden" name="proofHash" value={file.hash} />
            </>
          )}

          <Input name="paidAmount" label={t("paidAmount")} type="number" step="0.01" min="0" />
          <Input name="paidAt" label={t("paidAt")} type="datetime-local" />
          <Input name="note" label={t("note")} />

          <Button type="submit" disabled={pending || !file || accounts.length === 0}>
            {t("submitProof")}
          </Button>

          {!state.ok && state.error !== "proof_duplicate" && (
            <p className="text-sm text-gray-700">{state.error}</p>
          )}
          {!state.ok && state.error === "proof_duplicate" && (
            <p className="text-sm text-gray-700">proof_duplicate</p>
          )}
        </form>
      )}
    </div>
  );
}
