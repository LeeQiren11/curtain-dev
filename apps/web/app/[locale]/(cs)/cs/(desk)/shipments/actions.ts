"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type EventResult = { ok: true } | { ok: false; error: string };

const KNOWN = new Set([
  "forbidden_role",
  "shipment_node_invalid",
  "occurred_at_required",
  "occurred_at_in_future",
  "order_not_found",
]);

/**
 * 登记物流节点（替代 GPS）。
 *
 * 只有客服/客服主管/仓库/管理员可以登记；客服的范围限制由 fn_order_visible 在数据库里判断，
 * 这里不做前端过滤——前端过滤拦不住伪造请求。
 */
export async function addShipmentEvent(input: {
  orderId: string;
  node: string;
  occurredAt: string;
  note?: string;
}): Promise<EventResult> {
  const session = await getSession();
  if (!session || !["cs", "cs_lead", "warehouse", "admin"].includes(session.role)) {
    return { ok: false, error: "forbidden" };
  }

  const when = new Date(input.occurredAt);
  if (Number.isNaN(when.getTime())) return { ok: false, error: "occurred_at_required" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_add_shipment_event", {
    p_order_id: input.orderId,
    p_node: input.node,
    p_occurred_at: when.toISOString(),
    p_note: input.note ?? undefined,
  });

  if (error) {
    const code = (error.message.trim().split("\n")[0] ?? "").trim();
    return { ok: false, error: KNOWN.has(code) ? code : "unknown_error" };
  }

  revalidatePath("/cs/shipments");
  revalidatePath(`/orders/${input.orderId}`);
  return { ok: true };
}
