"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import { uuidLike } from "@/lib/validation/order";
import type { AdminResult } from "@/lib/admin/cms-actions";

/** 客户确认收货（8.3）：已送达 → 已完成；数据库只允许本人订单 */
export async function confirmReceivedAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  const s = await getSession();
  if (!s || s.role !== "customer") return { ok: false, code: "forbidden_role" };
  const id = uuidLike.safeParse(fd.get("orderId"));
  if (!id.success) return { ok: false, code: "invalid_input" };
  const db = await createClient();
  const r = await callRpc(db, "fn_customer_confirm_received", { p_order_id: id.data });
  if (!r.ok) return { ok: false, code: r.code };
  revalidatePath("/[locale]/orders/[id]", "page");
  revalidatePath("/[locale]/orders", "page");
  return { ok: true };
}
