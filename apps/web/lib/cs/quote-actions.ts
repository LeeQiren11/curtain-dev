"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import { cartItemSchema, paymentPlanSchema, uuidLike } from "@/lib/validation/order";
import { consigneeSchema } from "@/lib/validation/consignee";
import type { AdminResult } from "@/lib/admin/cms-actions";

/**
 * T17 客服工具（12.5、12.6）：查找客户、生成报价、代客下单。
 * 价格一律由数据库计算（fn_cs_create_quote / fn_create_order），客服不能改价；
 * 客服只能操作本人负责国家的客户（数据库函数里校验 agent_countries）。
 */

const CS_ROLES = ["cs", "cs_lead"] as const;
async function requireCs() {
  const s = await getSession();
  return s && (CS_ROLES as readonly string[]).includes(s.role) ? s : null;
}

export type CustomerHit = { id: string; email: string | null; full_name: string | null; company: string | null; phone: string | null; country_code: string | null; locale: string | null };

export async function findCustomersAction(query: string): Promise<CustomerHit[]> {
  if (!(await requireCs())) return [];
  const q = String(query ?? "").trim().slice(0, 80);
  if (q.length < 2) return [];
  const db = await createClient();
  const res = await callRpc<CustomerHit[]>(db, "fn_cs_find_customers", { p_query: q });
  return res.ok ? res.data ?? [] : [];
}

const itemsSchema = z.array(cartItemSchema).min(1).max(100);

export type QuoteResult =
  | { ok: true; quoteNo: string; shareToken: string; totalUsd: number; currency: string | null; totalLocal: number | null }
  | { ok: false; error: string };

export async function createQuoteAction(input: {
  customerId: string | null; country: string; items: { sku_id: string; qty: number }[]; validDays: number; note?: string;
}): Promise<QuoteResult> {
  if (!(await requireCs())) return { ok: false, error: "forbidden_role" };
  const items = itemsSchema.safeParse(input.items);
  if (!items.success) return { ok: false, error: "cart_empty" };
  if (input.customerId !== null && !uuidLike.safeParse(input.customerId).success) return { ok: false, error: "customer_not_found" };
  if (!/^[A-Z]{2}$/.test(input.country)) return { ok: false, error: "country_not_open" };
  const days = Math.round(Number(input.validDays));
  if (!Number.isFinite(days) || days < 1 || days > 60) return { ok: false, error: "invalid_input" };
  const db = await createClient();
  const res = await callRpc<{ quote_no: string; share_token: string; total_usd: number; currency?: string; total_local?: number }>(db, "fn_cs_create_quote", {
    p_customer_id: input.customerId, p_country: input.country, p_items: items.data, p_valid_days: days,
    p_note: String(input.note ?? "").trim().slice(0, 500) || null,
  });
  if (!res.ok) return { ok: false, error: res.code };
  revalidatePath("/[locale]/cs/quotes", "page");
  return {
    ok: true, quoteNo: res.data.quote_no, shareToken: res.data.share_token, totalUsd: Number(res.data.total_usd),
    currency: res.data.currency ?? null, totalLocal: res.data.total_local === undefined ? null : Number(res.data.total_local),
  };
}

export async function cancelQuoteAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await requireCs())) return { ok: false, code: "forbidden_role" };
  const id = uuidLike.safeParse(fd.get("quoteId"));
  if (!id.success) return { ok: false, code: "invalid_input" };
  const db = await createClient();
  const res = await callRpc(db, "fn_cs_cancel_quote", { p_quote_id: id.data });
  if (!res.ok) return { ok: false, code: res.code };
  revalidatePath("/[locale]/cs/quotes", "page");
  return { ok: true };
}

export type AssistedOrderResult = { ok: true; orderId: string } | { ok: false; error: string };

/** 代客下单（12.6）：同一个 fn_create_order，带 p_customer_id；金额仍由数据库计算 */
export async function createAssistedOrderAction(input: {
  customerId: string; country: string; plan: string; items: { sku_id: string; qty: number }[];
  consignee: { name: string; phone: string; address: string; city: string; postal_code?: string; tax_id?: string };
}): Promise<AssistedOrderResult> {
  if (!(await requireCs())) return { ok: false, error: "forbidden_role" };
  if (!uuidLike.safeParse(input.customerId).success) return { ok: false, error: "customer_id_required" };
  const items = itemsSchema.safeParse(input.items);
  const plan = paymentPlanSchema.safeParse(input.plan);
  const consignee = consigneeSchema.safeParse({
    ...input.consignee,
    postal_code: input.consignee.postal_code?.trim() || undefined,
    tax_id: input.consignee.tax_id?.trim() || undefined,
  });
  if (!items.success) return { ok: false, error: "cart_empty" };
  if (!plan.success) return { ok: false, error: "invalid_input" };
  if (!consignee.success) return { ok: false, error: "consignee_invalid" };
  if (!/^[A-Z]{2}$/.test(input.country)) return { ok: false, error: "country_not_open" };
  const db = await createClient();
  const res = await callRpc<string>(db, "fn_create_order", {
    p_cart: items.data, p_country: input.country, p_plan: plan.data, p_consignee: consignee.data, p_customer_id: input.customerId,
  });
  if (!res.ok) return { ok: false, error: res.code };
  revalidatePath("/[locale]/cs/review", "page");
  return { ok: true, orderId: res.data };
}
