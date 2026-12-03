import "server-only";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";
import { uuidLike } from "@/lib/validation/order";
import type { PickSku } from "@/components/cs/LineItems";
import type { CustomerHit } from "./quote-actions";

/** 报价与代客下单页共用数据：可售 SKU（公开售价）、本人可操作的国家、URL 里带的客户 */
export async function loadCsToolData(customerId?: string) {
  const session = await getSession();
  const db = await createClient();
  const tc = await getTranslations("contact");
  const [{ data: skuRows }, { data: countryRows }, { data: me }, { data: fxRows }] = await Promise.all([
    db.from("v_public_skus").select("id, sku_code, product_name, color, sell_price_usd, moq, unit, factory_code, images").order("sku_code").limit(1000),
    db.from("countries").select("code").eq("enabled", true).order("sort"),
    session ? db.from("profiles").select("agent_countries").eq("id", session.userId).maybeSingle() : Promise.resolve({ data: null }),
    db.rpc("fn_public_fx_rates"),
  ]);
  const fxOf = new Map((fxRows ?? []).map((r) => [r.country_code, { currency: r.currency, rate: r.rate === null ? null : Number(r.rate) }]));
  const allowed = session?.role === "cs" ? new Set(me?.agent_countries ?? []) : null;
  const countries = (countryRows ?? [])
    .filter((c) => !allowed || allowed.has(c.code))
    .map((c) => ({
      code: c.code,
      label: tc.has(`countries.${c.code}`) ? tc(`countries.${c.code}`) : c.code,
      // 今日汇率，仅用于报价预估显示；报价生成时数据库锁定当时的汇率
      currency: fxOf.get(c.code)?.currency ?? null,
      rate: fxOf.get(c.code)?.rate ?? null,
    }));
  const skus: PickSku[] = (skuRows ?? [])
    .filter((s) => s.id && s.sku_code && s.sell_price_usd !== null)
    .map((s) => ({
      id: s.id!, sku_code: s.sku_code!, product_name: s.product_name, color: s.color, sell_price_usd: Number(s.sell_price_usd),
      moq: Number(s.moq ?? 1), unit: s.unit, factory_code: s.factory_code, image: s.images?.[0] ?? null,
    }));

  let customer: CustomerHit | null = null;
  if (customerId && uuidLike.safeParse(customerId).success) {
    // RLS：客服只能读到本人负责国家的客户资料
    const { data } = await db.from("profiles").select("id, full_name, company, phone, country_code, locale").eq("id", customerId).eq("role", "customer").maybeSingle();
    if (data) customer = { ...data, email: null };
  }
  return { skus, countries, customer };
}
