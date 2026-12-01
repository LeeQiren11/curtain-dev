"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { buildProductArgs, type ProductInput } from "@/lib/factory/products";

export type SubmitState = { ok: true; productId: string } | { ok: false; error: string };

/** 数据库抛出的业务错误码，原样回传，界面统一按 errors.* 显示。 */
const KNOWN = new Set([
  "forbidden_role",
  "category_required",
  "name_zh_required",
  "sku_required",
  "sku_code_required",
  "moq_invalid",
  "factory_price_invalid",
  "product_not_found",
  "sku_not_found",
]);

function toErrorCode(message: string): string {
  const code = message.trim().split("\n")[0] ?? "";
  return KNOWN.has(code) ? code : "unknown_error";
}

/**
 * 提交产品（T07A）。工厂只能提交自己的产品；状态由数据库强制为 pending_review，
 * 工厂无法自行发布——这里不传任何状态，避免绕过审核。
 */
export async function submitProduct(input: ProductInput): Promise<SubmitState> {
  const session = await getSession();
  if (!session || session.role !== "factory") return { ok: false, error: "forbidden" };

  const built = buildProductArgs(input);
  if (!built.ok) return { ok: false, error: built.error };

  const supabase = await createClient();
  // 生成的类型把可空参数标成了 string；数据库实际接受 null 表示"新建"。仅此处收窄。
  const args = {
    ...built.args,
    p_product_id: built.args.p_product_id as unknown as string,
    p_cover_url: built.args.p_cover_url as unknown as string,
  };
  const { data, error } = await supabase.rpc("fn_factory_submit_product", args);

  if (error) return { ok: false, error: toErrorCode(error.message) };

  revalidatePath("/factory/products");
  return { ok: true, productId: String(data) };
}
