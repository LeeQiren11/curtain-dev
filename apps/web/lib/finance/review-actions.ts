"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import { getSession } from "@/lib/auth/session";
import { reviewAmount } from "./payment-summary";
import { z } from "zod";

/**
 * 财务审核付款单（T11）：调用数据库 fn_review_payment。
 * 金额校验、状态机、差额阈值二次确认、审计全部在数据库函数内完成（security definer）。
 * 前端只传 paymentId 与 decision + 财务填写字段，不信任前端金额之外的价格。
 */
export type ReviewPaymentResult =
  | { ok: true; status?: string }
  | { ok: false; code: string };

function failure(code = "unknown_error"): ReviewPaymentResult {
  return { ok: false, code };
}

export async function reviewPaymentAction(
  _prev: ReviewPaymentResult,
  formData: FormData,
): Promise<ReviewPaymentResult> {
  const paymentId = String(formData.get("paymentId") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  const actualAmount = String(formData.get("actualAmount") ?? "").trim();
  const bankTxnRef = String(formData.get("bankTxnRef") ?? "").trim();
  const feeAmount = String(formData.get("feeAmount") ?? "").trim();
  const fxNote = String(formData.get("fxNote") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  const session = await getSession();
  if (!session || (session.role !== "finance" && session.role !== "admin")) return failure("forbidden");
  if (!z.guid().safeParse(paymentId).success || (decision !== "approve" && decision !== "reject")) return failure();

  const supabase = await createClient();
  const args: Record<string, unknown> = { p_payment_id: paymentId, p_decision: decision };
  if (decision === "approve") {
    const amount = reviewAmount(actualAmount);
    const fee = reviewAmount(feeAmount);
    if ((actualAmount && amount === null) || (!actualAmount && session.role !== "admin") || (feeAmount && fee === null)) return failure();
    if (amount !== null) args.p_actual_amount = amount;
    if (fee !== null) args.p_fee_amount = fee;
    if (bankTxnRef) args.p_bank_txn_ref = bankTxnRef;
    if (fxNote) args.p_fx_note = fxNote;
  } else {
    if (!reason) return failure();
    args.p_reason = reason;
  }

  const r = await callRpc<{ ok?: boolean; status?: string; code?: string; payment_state?: string }>(
    supabase,
    "fn_review_payment",
    args,
  );

  if (!r.ok) return failure(r.code);
  const result = r.data;
  if (result?.ok !== true && result?.code !== "needs_admin_approval") return failure();

  revalidatePath("/[locale]/finance/payments", "page");
  revalidatePath("/[locale]/finance/orders", "page");
  revalidatePath("/[locale]/orders/[id]", "page");
  return result.ok === true ? { ok: true, status: result.status } : failure("needs_admin_approval");
}
