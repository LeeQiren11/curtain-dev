"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type DispatchResult = { ok: true } | { ok: false; error: string };

const KNOWN = new Set([
  "forbidden_role",
  "sub_order_not_found",
  "state_invalid",
  "shipping_info_required",
  "expected_arrival_invalid",
  "payment_not_cleared",
]);

function code(message: string): string {
  const first = (message.trim().split("\n")[0] ?? "").trim();
  return KNOWN.has(first) ? first : "unknown_error";
}

/**
 * 工厂推进备货单（T12）。三种动作由数据库校验前置状态：
 * 接单（dispatched → accepted）、开始生产（accepted → in_production）、
 * 发往仓库（in_production → shipped_to_warehouse，必须填承运商、运单号、预计到仓日期）。
 * 前端不判断状态是否允许，只把按钮和当前状态对应上，真正的把关在 fn_factory_* 里。
 */
export async function acceptDispatch(subOrderId: string): Promise<DispatchResult> {
  return run(subOrderId, "fn_factory_accept", { p_sub_order_id: subOrderId });
}

export async function startProduction(subOrderId: string): Promise<DispatchResult> {
  return run(subOrderId, "fn_factory_start", { p_sub_order_id: subOrderId });
}

export async function shipDispatch(input: {
  subOrderId: string;
  carrier: string;
  trackingNo: string;
  expectedArrival: string;
}): Promise<DispatchResult> {
  if (!input.carrier.trim() || !input.trackingNo.trim()) return { ok: false, error: "shipping_info_required" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expectedArrival)) return { ok: false, error: "expected_arrival_invalid" };

  return run(input.subOrderId, "fn_factory_ship", {
    p_sub_order_id: input.subOrderId,
    p_carrier: input.carrier.trim(),
    p_tracking_no: input.trackingNo.trim(),
    p_expected_arrival: input.expectedArrival,
  });
}

async function run(
  subOrderId: string,
  fn: "fn_factory_accept" | "fn_factory_start" | "fn_factory_ship",
  args: Record<string, unknown>,
): Promise<DispatchResult> {
  const session = await getSession();
  if (!session || session.role !== "factory") return { ok: false, error: "forbidden" };

  const supabase = await createClient();
  // 三个函数参数不同，逐个收窄类型；业务上都是"改自己厂的备货单状态"
  const { error } = await supabase.rpc(fn as never, args as never);
  if (error) return { ok: false, error: code(error.message) };

  revalidatePath("/factory/dispatches");
  revalidatePath(`/factory/dispatches/${subOrderId}`);
  return { ok: true };
}
