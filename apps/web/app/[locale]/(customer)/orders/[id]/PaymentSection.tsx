"use client";

import { useActionState, useState, useTransition } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { submitPaymentAction, type SubmitPaymentResult } from "@/lib/order/payment-actions";
import { startPaymentAction } from "@/lib/order/online-payment-actions";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { asI18n, pick, type I18nText } from "@/lib/i18n/pick";
import { formatMoney } from "@/lib/i18n/format";
import { methodFeeUsd } from "@/lib/payments/catalog";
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
  tax_usd: number;
  method: string | null;
  method_fee_usd: number;
  actual_amount: number;
};

type Account = {
  id: string;
  type: string;
  label: I18nText;
  account_name: string | null;
  account_no: string | null;
  currency: string;
};

/** 可选付款方式：bank_transfer 与已在后台配置好的在线方式 */
export type MethodOption = { method: string; feePercent: number; feeFixedUsd: number; online: boolean; chargeCurrency?: "local" | "USD" };

const initial: SubmitPaymentResult = { ok: true };

// 付款区块：选择付款方式（显示手续费）→ 在线支付跳转，或银行转账上传凭证（fn_submit_payment）
export function PaymentSection({ payments, accounts, methods, fx, flash }: {
  payments: Payment[];
  accounts: Account[];
  methods: MethodOption[];
  fx: number;
  flash?: "return" | "cancel" | null;
}) {
  const t = useTranslations("payment");
  const tm = useTranslations("payMethod");

  return (
    <section className="flex flex-col gap-6">
      <h2 className="border-b border-ink pb-2 text-lg font-medium">{tm("title")}</h2>
      {flash === "return" && <p role="status" className="border border-gray-100 bg-sand p-4 text-sm">◐ {tm("returned")}</p>}
      {flash === "cancel" && <p role="status" className="border border-gray-100 p-4 text-sm">{tm("cancelled")}</p>}
      {accounts.length === 0 && methods.every((m) => !m.online) && <p className="text-sm text-gray-700">{t("noAccount")}</p>}

      <div className="flex flex-col gap-4">
        {payments.map((p) => (
          <PaymentCard key={p.id} payment={p} accounts={accounts} methods={methods} fx={fx} />
        ))}
      </div>
    </section>
  );
}

function feeLabel(m: MethodOption, locale: Locale, free: string): string {
  const parts: string[] = [];
  if (m.feePercent > 0) parts.push(`${Math.round(m.feePercent * 10000) / 100}%`);
  if (m.feeFixedUsd > 0) parts.push(formatMoney(m.feeFixedUsd, "USD", locale));
  return parts.length ? `+${parts.join(" + ")}` : free;
}

function PaymentCard({ payment, accounts, methods, fx }: { payment: Payment; accounts: Account[]; methods: MethodOption[]; fx: number }) {
  const t = useTranslations("payment");
  const tm = useTranslations("payMethod");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [state, formAction, pending] = useActionState(submitPaymentAction, initial);
  const [file, setFile] = useState<{ url: string; hash: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [starting, startTransition] = useTransition();
  const [startError, setStartError] = useState<string | null>(null);

  const canPay = payment.status === "pending" || payment.status === "rejected" || payment.status === "partial";
  const locked = payment.actual_amount > 0; // 已部分到账：不能再换方式
  const offered = locked ? methods.filter((m) => m.method === payment.method) : methods;
  const [selected, setSelected] = useState<string>(
    payment.method && offered.some((m) => m.method === payment.method) ? payment.method : offered[0]?.method ?? "bank_transfer",
  );
  const sel = offered.find((m) => m.method === selected);

  // 预览：选中方式后的手续费与应付（与数据库 fn_payment_start 同一算法；以数据库结果为准）
  const baseUsd = Math.round((payment.amount_usd - payment.method_fee_usd) * 100) / 100;
  const previewFee = locked ? payment.method_fee_usd : sel ? methodFeeUsd(baseUsd, sel.feePercent, sel.feeFixedUsd) : payment.method_fee_usd;
  const previewUsd = Math.round((baseUsd + previewFee) * 100) / 100;
  const previewLocal = payment.currency === "USD" ? previewUsd : Math.round(previewUsd * fx * 100) / 100;

  function choose(method: string) {
    setSelected(method);
    setStartError(null);
    const m = offered.find((x) => x.method === method);
    // 银行转账：立即把手续费写入付款单，页面显示的应付金额与收款信息保持一致
    if (m && !m.online && payment.method !== method && !locked) {
      startTransition(async () => {
        const r = await startPaymentAction({ paymentId: payment.id, method, locale });
        if (!r.ok) setStartError(r.error);
        else router.refresh();
      });
    }
  }

  function payOnline() {
    setStartError(null);
    startTransition(async () => {
      const r = await startPaymentAction({ paymentId: payment.id, method: selected, locale });
      if (!r.ok) setStartError(r.error);
      else if (r.redirectUrl) window.location.assign(r.redirectUrl);
    });
  }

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
        setUploadError(te("unknown_error"));
        return;
      }
      const json = (await res.json()) as { path: string; hash: string };
      setFile({ url: json.path, hash: json.hash });
    } catch {
      setUploadError(te("unknown_error"));
    } finally {
      setUploading(false);
    }
  }

  const errText = (code: string) => (te.has(code) ? te(code) : te("unknown_error"));

  return (
    <div className="flex flex-col gap-3 border border-gray-100 p-4">
      <div className="flex items-center justify-between">
        <span className="text-base font-medium">{t(`kind.${payment.kind}`)}</span>
        <span className="text-sm text-gray-700">{t(`state.${payment.status}`)}</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {payment.tax_usd > 0 && (<>
          <dt className="text-gray-700">{tm("includesTax")}</dt>
          <dd className="tabular-nums">{formatMoney(payment.tax_usd, "USD", locale)}</dd>
        </>)}
        {(canPay ? previewFee : payment.method_fee_usd) > 0 && (<>
          <dt className="text-gray-700">{tm("fee")}</dt>
          <dd className="tabular-nums">{formatMoney(canPay ? previewFee : payment.method_fee_usd, "USD", locale)}</dd>
        </>)}
        <dt className="text-gray-700">{t("amountUsd")}</dt>
        <dd className="tabular-nums">{formatMoney(canPay ? previewUsd : payment.amount_usd, "USD", locale)}</dd>
        <dt className="text-gray-700">{t("amountLocal")}</dt>
        <dd className="font-medium tabular-nums">{formatMoney(canPay ? previewLocal : payment.amount_local, payment.currency, locale)}</dd>
        <dt className="text-gray-700">{t("referenceCode")}</dt>
        <dd className="tabular-nums">{payment.reference_code}</dd>
        {payment.method && !canPay && (<>
          <dt className="text-gray-700">{tm("method")}</dt>
          <dd>{tm(`m.${payment.method}`)}</dd>
        </>)}
      </dl>

      {payment.reject_reason && <p className="text-sm text-gray-700">{payment.reject_reason}</p>}
      {payment.proof_url && <p className="text-xs text-gray-500">{t("proofUpload")} ✓</p>}

      {canPay && offered.length > 0 && (
        <fieldset className="flex flex-col gap-2 border-t border-gray-100 pt-3" disabled={starting}>
          <legend className="mb-1 text-sm font-medium">{tm("choose")}</legend>
          <div className="grid gap-2 tablet:grid-cols-2">
            {offered.map((m) => (
              <label key={m.method}
                className={`flex min-h-touch cursor-pointer items-center justify-between gap-3 border px-3 py-2 text-sm ${selected === m.method ? "border-ink" : "border-gray-100"}`}>
                <span className="flex items-center gap-2">
                  <input type="radio" name={`method-${payment.id}`} value={m.method} checked={selected === m.method}
                    onChange={() => choose(m.method)} />
                  {tm(`m.${m.method}`)}
                </span>
                <span className="text-xs text-gray-500 tabular-nums">{feeLabel(m, locale, tm("noFee"))}</span>
              </label>
            ))}
          </div>
          {sel?.online && sel.chargeCurrency === "USD" && payment.currency !== "USD" && fx > 0 && (
            <p className="text-xs text-gray-700">
              {tm("chargedInUsd", {
                amount: formatMoney(Math.round(((previewLocal - payment.actual_amount) / fx) * 100) / 100, "USD", locale),
                local: formatMoney(previewLocal - payment.actual_amount, payment.currency, locale),
              })}
            </p>
          )}
          {sel?.online && (
            <Button type="button" onClick={payOnline} disabled={starting}>
              {starting ? tc("loading") : tm("payNow", { amount: formatMoney(previewLocal, payment.currency, locale) })}
            </Button>
          )}
          {startError && <p role="alert" className="text-sm text-gray-700">■ {errText(startError)}</p>}
        </fieldset>
      )}

      {canPay && (!sel || !sel.online) && (
        <form action={formAction} className="flex flex-col gap-3 border-t border-gray-100 pt-3">
          <input type="hidden" name="paymentId" value={payment.id} />
          <p className="text-xs text-gray-500">{tm("bankHint")}</p>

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

          <Button type="submit" disabled={pending || starting || !file || accounts.length === 0}>
            {t("submitProof")}
          </Button>

          {!state.ok && state.error && <p role="alert" className="text-sm text-gray-700">■ {errText(state.error)}</p>}
        </form>
      )}
    </div>
  );
}
