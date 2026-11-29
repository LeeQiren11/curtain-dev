"use client";

import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { reviewPaymentAction, type ReviewPaymentResult } from "@/lib/finance/review-actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export type ReviewPayment = {
  id: string;
  orderNo: string;
  kind: string;
  referenceCode: string;
  amountLocal: number;
  amountUsd: number;
  currency: string;
  customerPaid: number | null;
  actualAmount: number;
  proofUrl: string | null;
  proofUploaded: boolean;
  staged: boolean; // 财务已暂存，等待管理员二次确认
};

const initial: ReviewPaymentResult = { ok: true };

/**
 * 财务审核表单（T11）：确认到账（actual_amount、bank_txn_ref、fee_amount、fx_note）
 * 或驳回（reason 必填）。差额超阈值时 fn_review_payment 返回 needs_admin_approval，
 * 页面提示等待管理员二次确认。金额只作展示，实际校验在数据库函数内完成。
 */
export function PaymentReviewCard({ payment, isAdmin }: { payment: ReviewPayment; isAdmin: boolean }) {
  const t = useTranslations("finance");
  const tp = useTranslations("payment");
  const te = useTranslations("errors");
  const uid = useId();
  const [approveState, approveAction, approvePending] = useActionState(reviewPaymentAction, initial);
  const [rejectState, rejectAction, rejectPending] = useActionState(reviewPaymentAction, initial);
  const busy = approvePending || rejectPending;
  const canReview = isAdmin || (!payment.staged && (approveState.ok || approveState.code !== "needs_admin_approval"));
  const errorText = (code: string) => te.has(code) ? te(code) : te("unknown_error");
  const decimals = payment.currency === "VND" || payment.currency === "IDR" ? 0 : 2;

  return (
    <article className="flex flex-col gap-4 border border-gray-100 p-4">
      <div className="flex items-center justify-between">
        <span className="text-base font-medium tabular-nums">{payment.orderNo}</span>
        <span className="text-sm text-gray-700">{tp(`kind.${payment.kind}`)}</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-gray-700">{t("referenceCode")}</dt>
        <dd className="tabular-nums">{payment.referenceCode}</dd>
        <dt className="text-gray-700">{t("amountDueUsd")}</dt>
        <dd className="tabular-nums">{payment.amountUsd.toFixed(2)} USD</dd>
        <dt className="text-gray-700">{t("amountDueLocal")}</dt>
        <dd className="tabular-nums">{payment.amountLocal.toFixed(decimals)} {payment.currency}</dd>
        <dt className="text-gray-700">{t("customerPaid")}</dt>
        <dd className="tabular-nums">
          {payment.customerPaid == null ? "—" : `${payment.customerPaid.toFixed(decimals)} ${payment.currency}`}
        </dd>
        {!payment.staged && payment.actualAmount > 0 && <>
          <dt className="text-gray-700">{t("received")}</dt>
          <dd className="tabular-nums">{payment.actualAmount.toFixed(decimals)} {payment.currency}</dd>
        </>}
      </dl>

      {payment.proofUrl ? (
        <a
          href={payment.proofUrl}
          target="_blank"
          rel="noreferrer"
          className="text-sm underline underline-offset-4 hover:text-gray-700"
        >
          {t("viewProof")}
        </a>
      ) : (
        <p className="text-sm text-gray-700">{payment.proofUploaded ? te("unknown_error") : t("noProof")}</p>
      )}

      {payment.staged && (
        <p role="status" className="text-sm text-gray-700">{t("secondReview")}</p>
      )}
      {!approveState.ok && approveState.code === "needs_admin_approval" && (
        <p role="status" className="text-sm text-gray-700">{t("needsAdminApproval")}</p>
      )}

      {canReview && <div className="flex flex-col gap-3 border-t border-gray-100 pt-3">
        {/* 确认到账 */}
        <form action={approveAction} className="flex flex-col gap-3">
          <input type="hidden" name="paymentId" value={payment.id} />
          <input type="hidden" name="decision" value="approve" />
          <Input
            name="actualAmount"
            label={t("actualAmount")}
            type="number"
            step="0.01"
            min="0"
            id={`${uid}-amount`}
            required={!payment.staged}
            defaultValue={payment.staged ? String(payment.actualAmount) : ""}
          />
          <Input id={`${uid}-bank`} name="bankTxnRef" label={t("bankTxnRef")} />
          <Input id={`${uid}-fee`} name="feeAmount" label={t("feeAmount")} type="number" step="0.01" min="0" />
          <Input id={`${uid}-fx`} name="fxNote" label={t("fxNote")} />
          <Button type="submit" disabled={busy || !payment.proofUrl}>
            {approvePending ? t("confirming") : t("approve")}
          </Button>
          {!approveState.ok && approveState.code !== "needs_admin_approval" && (
            <p role="alert" className="text-sm text-gray-700">{errorText(approveState.code)}</p>
          )}
        </form>

        {/* 驳回 */}
        <form action={rejectAction} className="flex flex-col gap-3">
          <input type="hidden" name="paymentId" value={payment.id} />
          <input type="hidden" name="decision" value="reject" />
          <Input id={`${uid}-reason`} name="reason" required label={t("rejectReason")} placeholder={t("rejectReasonPlaceholder")} />
          <Button type="submit" variant="outline" disabled={busy}>
            {rejectPending ? t("confirming") : t("reject")}
          </Button>
          {!rejectState.ok && <p role="alert" className="text-sm text-gray-700">{errorText(rejectState.code)}</p>}
        </form>
      </div>}
    </article>
  );
}
