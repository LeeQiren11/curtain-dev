"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export type CustomerHit = {
  id: string;
  full_name: string | null;
  company: string | null;
  phone: string | null;
  country_code: string | null;
  order_count: number;
  total_usd: number;
  total_meters: number;
};

export type SkuHit = {
  sku_id: string;
  sku_code: string;
  product_name: string;
  unit: string;
  moq: number;
  sell_price_usd: number;
};

export type FormResult<T> = { ok: true; data: T } | { ok: false; error: string };

const STAFF = new Set(["cs", "cs_lead", "admin"]);

function firstLine(message: string): string {
  return (message.trim().split("\n")[0] ?? "").trim();
}

/** 客户检索（按姓名/公司/电话/ID 模糊匹配），带历史订单数与米数。 */
export async function searchCustomers(query: string): Promise<FormResult<CustomerHit[]>> {
  const session = await getSession();
  if (!session || !STAFF.has(session.role)) return { ok: false, error: "forbidden" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_cs_search_customers", { p_query: query });
  if (error) return { ok: false, error: firstLine(error.message) };
  return { ok: true, data: (data ?? []) as unknown as CustomerHit[] };
}

/** 客户 360：订单数、累计金额、累计米数、买过的产品。 */
export async function customer360(customerId: string): Promise<FormResult<Json>> {
  const session = await getSession();
  if (!session || !STAFF.has(session.role)) return { ok: false, error: "forbidden" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_customer_360", { p_customer_id: customerId });
  if (error) return { ok: false, error: firstLine(error.message) };
  return { ok: true, data: (data ?? {}) as Json };
}

/** 货品检索（只看已发布产品，不暴露工厂价）。 */
export async function searchSkus(query: string): Promise<FormResult<SkuHit[]>> {
  const session = await getSession();
  if (!session || !STAFF.has(session.role)) return { ok: false, error: "forbidden" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_cs_search_skus", { p_query: query });
  if (error) return { ok: false, error: firstLine(error.message) };
  return { ok: true, data: (data ?? []) as unknown as SkuHit[] };
}

/** 存一个新地址到客户地址簿，返回地址 id。 */
export async function saveAddress(input: {
  customerId: string;
  label?: string;
  consignee: Json;
  isDefault?: boolean;
}): Promise<FormResult<string>> {
  const session = await getSession();
  if (!session || !STAFF.has(session.role)) return { ok: false, error: "forbidden" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_save_customer_address", {
    p_customer_id: input.customerId,
    p_consignee: input.consignee,
    p_label: input.label ?? undefined,
    p_is_default: input.isDefault ?? false,
  });
  if (error) return { ok: false, error: firstLine(error.message) };
  return { ok: true, data: String(data) };
}

/**
 * 代客下单。金额由 fn_create_order 在数据库里按当前售价重算，
 * 前端传的只是 sku_id 与数量——传价格也没用，函数不接受。
 */
export async function createOrderForCustomer(input: {
  customerId: string;
  country: string;
  plan: "full" | "deposit30" | "deposit50";
  consignee: Json;
  items: { sku_id: string; qty: number }[];
}): Promise<FormResult<string>> {
  const session = await getSession();
  if (!session || !STAFF.has(session.role)) return { ok: false, error: "forbidden" };
  if (input.items.length === 0) return { ok: false, error: "cart_empty" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_create_order", {
    p_cart: input.items as unknown as Json,
    p_country: input.country,
    p_plan: input.plan,
    p_consignee: input.consignee,
    p_customer_id: input.customerId,
  });

  if (error) return { ok: false, error: firstLine(error.message) };

  revalidatePath("/cs/orders");
  return { ok: true, data: String(data) };
}
