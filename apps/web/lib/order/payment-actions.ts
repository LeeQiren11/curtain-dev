"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/**
 * 提交付款凭证（T10）：调用数据库 fn_submit_payment。
 * 金额、状态校验、凭证哈希去重、账户校验都在数据库函数内完成（security definer）。
 * 前端只上传文件拿到 {bucket, path, hash}，再把 hash 与 path 提交。
 */
export type SubmitPaymentResult = { ok: true } | { ok: false; error: string };

export async function submitPaymentAction(
  _prev: SubmitPaymentResult,
  formData: FormData,
): Promise<SubmitPaymentResult> {
  const paymentId = String(formData.get("paymentId") ?? "").trim();
  const accountId = String(formData.get("accountId") ?? "").trim();
  const proofUrl = String(formData.get("proofUrl") ?? "").trim();
  const proofHash = String(formData.get("proofHash") ?? "").trim();
  const paidAmount = String(formData.get("paidAmount") ?? "").trim();
  const paidAt = String(formData.get("paidAt") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  if (!paymentId || !accountId || !proofUrl || !proofHash) return { ok: false, error: "proof_required" };

  const supabase = await createClient();
  // fn_submit_payment 的 p_paid_amount/p_paid_at/p_note 在数据库可空，但 Supabase 类型生成
  // 将其标为非 null（无法从 plpgsql 签名推断可空性）。此处用 undefined 表示「未填」，运行时省略该键。
  const { data, error } = await supabase.rpc("fn_submit_payment", {
    p_payment_id: paymentId,
    p_account_id: accountId,
    p_proof_url: proofUrl,
    p_proof_hash: proofHash,
    p_paid_amount: (paidAmount ? Number(paidAmount) : undefined) as unknown as number,
    p_paid_at: (paidAt ? new Date(paidAt).toISOString() : undefined) as unknown as string,
    p_note: (note || undefined) as unknown as string,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  // fn_submit_payment 返回 jsonb：{ok:false, code:'proof_duplicate'} 或 {ok:true}
  const result = data as { ok?: boolean; code?: string };
  if (result && result.ok === false) {
    return { ok: false, error: result.code ?? "proof_duplicate" };
  }

  revalidatePath("/[locale]/orders/[id]", "page");
  return { ok: true };
}
