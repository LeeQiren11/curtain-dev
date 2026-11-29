"use server";

import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { createSitesOrder } from "@/lib/sites-backend/orders";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createOrderSchema } from "@/lib/validation/order";
import type { Locale } from "@/lib/i18n/config";

/**
 * 结算下单（T09）：调用数据库 fn_create_order（金额、起订量、汇率、付款单都在数据库内处理）。
 * 前端只提交 sku_id + qty + country + plan + consignee，绝不提交价格。
 * 错误码与 messages.errors.* 对齐（fn_create_order 的异常消息即错误码）。
 */
export type CheckoutActionResult = { ok: true; orderId: string } | { ok: false; error: string };

export async function checkoutAction(
  _locale: Locale,
  _prev: CheckoutActionResult,
  formData: FormData,
): Promise<CheckoutActionResult> {
  let cart: unknown;
  try {
    cart = JSON.parse(String(formData.get("cart") ?? "[]"));
  } catch {
    return { ok: false, error: "cart_empty" };
  }

  const country = String(formData.get("country") ?? "").trim().toUpperCase();
  const plan = String(formData.get("plan") ?? "full");

  const consignee = {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    city: String(formData.get("city") ?? "").trim(),
    postal_code: String(formData.get("postalCode") ?? "").trim() || undefined,
    tax_id: String(formData.get("taxId") ?? "").trim() || undefined,
  };

  const parsed = createOrderSchema.safeParse({ cart, country, plan, consignee });
  if (!parsed.success) return { ok: false, error: "invalid_order" };

  const sites = await currentSitesAccount();
  if (sites.status !== "unavailable") {
    if (sites.status !== "signed-in" || sites.account.role !== "customer") {
      return { ok: false, error: "invalid_order" };
    }
    const requestId = z.guid().safeParse(formData.get("requestId"));
    if (!requestId.success) return { ok: false, error: "invalid_order" };
    const created = await createSitesOrder(sites.db, sites.account.userId, requestId.data, parsed.data);
    return created ? { ok: true, orderId: created.id } : { ok: false, error: "invalid_order" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_create_order", {
    p_cart: parsed.data.cart,
    p_country: parsed.data.country,
    p_plan: parsed.data.plan,
    p_consignee: parsed.data.consignee,
  });

  if (error) {
    // fn_create_order 的异常消息即错误码（如 moq_not_met、country_not_open、qty_invalid）
    const msg = error.message.toLowerCase();
    const code = msg.includes("moq") ? "moq_not_met" : msg.includes("country") ? "country_not_open" : msg.includes("qty") ? "qty_invalid" : msg.includes("cart") ? "cart_empty" : "invalid_order";
    return { ok: false, error: code };
  }

  const orderId = data as string;
  return { ok: true, orderId };
}
