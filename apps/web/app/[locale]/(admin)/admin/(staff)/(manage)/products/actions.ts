"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type ReviewState = { ok: true } | { ok: false; error: string };

const PRODUCT_ERRORS = new Set(["forbidden_role", "product_not_found", "product_state_invalid", "action_invalid"]);
const PROFILE_ERRORS = new Set([
  "forbidden_role",
  "factory_not_found",
  "profile_not_pending",
  "reject_reason_required",
]);

function code(message: string, known: Set<string>): string {
  const first = (message.trim().split("\n")[0] ?? "").trim();
  return known.has(first) ? first : "unknown_error";
}

/**
 * 运营审核产品（T07A 的闭环）：pending_review → published，或 published/pending_review → hidden。
 * 发布时数据库会把译文标记为已校对并重算售价（fn_admin_publish_product），前端不做任何计算。
 */
export async function reviewProduct(input: { productId: string; action: "publish" | "hide" }): Promise<ReviewState> {
  const session = await getSession();
  if (!session || session.role !== "admin") return { ok: false, error: "forbidden" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_admin_publish_product", {
    p_product_id: input.productId,
    p_action: input.action,
  });
  if (error) return { ok: false, error: code(error.message, PRODUCT_ERRORS) };

  revalidatePath("/admin/products");
  revalidatePath("/factories");
  return { ok: true };
}

/**
 * 运营审核厂家资料：通过则把 profile_draft 写入公开字段；驳回必须填原因（写审计）。
 */
export async function reviewProfile(input: {
  factoryId: string;
  approve: boolean;
  reason?: string;
}): Promise<ReviewState> {
  const session = await getSession();
  if (!session || session.role !== "admin") return { ok: false, error: "forbidden" };

  const reason = (input.reason ?? "").trim();
  if (!input.approve && !reason) return { ok: false, error: "reject_reason_required" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_admin_review_profile", {
    p_factory_id: input.factoryId,
    p_approve: input.approve,
    p_reason: input.approve ? undefined : reason,
  });
  if (error) return { ok: false, error: code(error.message, PROFILE_ERRORS) };

  revalidatePath("/admin/products");
  revalidatePath("/factories");
  return { ok: true };
}
