"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { reviewOrderAction, type ReviewResult } from "@/lib/cs/review-actions";
import { Button } from "@/components/ui/Button";

type Account = { id: string; label: string; provider: string; summary: string };

/** 审核表单：选择收款账户（XTransfer）并通过，或填写原因驳回。 */
export function ReviewForm({ orderId, accounts, regenerate }: { orderId: string; accounts: Account[]; regenerate: boolean }) {
  const t = useTranslations("csReview");
  const te = useTranslations("errors");
  const [state, action, pending] = useActionState<ReviewResult, FormData>(reviewOrderAction, { ok: false });
  const [mode, setMode] = useState<"approve" | "reject">("approve");

  return (
    <form action={action} className="flex flex-col gap-4 border border-gray-100 bg-paper p-5">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="decision" value={mode} />
      <div className="flex gap-2" role="radiogroup">
        {(["approve", "reject"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={`min-h-touch flex-1 border px-3 text-sm ${mode === m ? "border-ink bg-ink text-paper" : "border-gray-300"}`}>
            {t(`decision.${m}`)}
          </button>
        ))}
      </div>

      {mode === "approve" && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t("chooseAccount")}</legend>
          {accounts.length === 0 && <p className="text-sm">■ {t("noAccounts")}</p>}
          {accounts.map((a, i) => (
            <label key={a.id} className="flex cursor-pointer items-start gap-3 border border-gray-100 p-3 has-[:checked]:border-ink">
              <input type="radio" name="accountId" value={a.id} defaultChecked={i === 0} className="mt-1" />
              <span className="flex flex-col text-sm">
                <span className="font-medium">{a.label} <span className="text-xs uppercase text-accent-deep">{a.provider}</span></span>
                <span className="text-xs text-gray-500">{a.summary}</span>
              </span>
            </label>
          ))}
          <p className="text-xs text-gray-500">{regenerate ? t("regenerateHint") : t("approveHint")}</p>
        </fieldset>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span>{mode === "reject" ? t("rejectReason") : t("noteOptional")}</span>
        <textarea name="note" rows={3} maxLength={500} required={mode === "reject"}
          className="rounded-field border border-gray-300 bg-paper p-2 text-sm" />
      </label>

      {state.code && !state.ok && <p role="alert" className="text-sm">■ {te.has(state.code) ? te(state.code) : te("unknown_error")}</p>}
      {state.ok && <p role="status" className="text-sm">● {t("done")}</p>}

      <Button type="submit" disabled={pending || (mode === "approve" && accounts.length === 0)}>
        {pending ? t("submitting") : mode === "approve" ? (regenerate ? t("regenerate") : t("approveSubmit")) : t("rejectSubmit")}
      </Button>
    </form>
  );
}
