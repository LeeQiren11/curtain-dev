"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import { createCollection } from "@/lib/payments/xtransfer";

export type ReviewResult = { ok: boolean; code?: string };

const schema = z.object({
  orderId: z.string().uuid(),
  decision: z.enum(["approve", "reject"]),
  accountId: z.string().uuid().optional(),
  note: z.string().trim().max(500).optional(),
});

/**
 * 客服审核订单（2026-12-02 新流程）。
 * 通过：先经 XTransfer 适配层取得收款附加信息（当前为手动模式，不调用外部接口），
 *       再由 fn_cs_review_order 在数据库内生成订单的收款信息（账户快照 + 付款备注码 + 金额）。
 * 驳回：必须填写原因，订单取消。
 * 权限以数据库函数为准；这里先做一次角色检查，避免无意义的调用。
 */
export async function reviewOrderAction(_prev: ReviewResult, formData: FormData): Promise<ReviewResult> {
  const session = await getSession();
  if (!session || !["cs", "cs_lead", "admin"].includes(session.role)) return { ok: false, code: "forbidden_role" };

  const parsed = schema.safeParse({
    orderId: formData.get("orderId"),
    decision: formData.get("decision"),
    accountId: formData.get("accountId") || undefined,
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const { orderId, decision, accountId, note } = parsed.data;
  if (decision === "reject" && !note) return { ok: false, code: "note_required" };
  if (decision === "approve" && !accountId) return { ok: false, code: "account_required" };

  const db = await createClient();
  let extra: Record<string, unknown> = {};
  if (decision === "approve") {
    const { data: order } = await db
      .from("orders")
      .select("order_no, country_code, display_currency, total_usd, tax_usd, fx_usd_to_local")
      .eq("id", orderId)
      .maybeSingle();
    if (!order) return { ok: false, code: "order_not_found" };
    const collection = await createCollection({
      orderNo: order.order_no,
      countryCode: order.country_code,
      currency: order.display_currency,
      referenceCode: "",
      amountLocal: Math.round((Number(order.total_usd) + Number(order.tax_usd ?? 0)) * Number(order.fx_usd_to_local) * 100) / 100,
    });
    extra = { ...collection };
  }

  const r = await callRpc(db, "fn_cs_review_order", {
    p_order_id: orderId,
    p_decision: decision,
    p_account_id: decision === "approve" ? accountId : null,
    p_extra: extra,
    p_note: note ?? null,
  });
  if (!r.ok) return { ok: false, code: r.code };
  revalidatePath("/[locale]/cs/review", "page");
  revalidatePath(`/[locale]/cs/review/${orderId}`, "page");
  return { ok: true };
}
