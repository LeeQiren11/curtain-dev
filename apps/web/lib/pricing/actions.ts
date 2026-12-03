"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/**
 * 定价引擎管理（T08）。加价规则与汇率的增删由 admin 操作，
 * RLS（pricing_rules_admin_write / fx_rates_admin_write）保证仅 admin 可写，
 * 审计与自动重算由数据库触发器（0010 reprice_*）完成，这里不做额外计算。
 */

export type PricingActionResult = { ok: true } | { ok: false; error: string };

const CATEGORIES = ["curtain", "sheer", "sofa"] as const;

function num(v: FormDataEntryValue | null): number | null {
  if (v === null) return null;
  const s = String(v).trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** 新增或更新加价规则（四级：全局/品类/厂家/品类+厂家）。factory_id 为空即全局；category 为空即全品类。 */
export async function upsertPricingRule(_prev: PricingActionResult, formData: FormData): Promise<PricingActionResult> {
  const factoryId = String(formData.get("factoryId") ?? "").trim() || null;
  const category = String(formData.get("category") ?? "").trim() || null;
  const markupRate = num(formData.get("markupRate"));

  if (markupRate === null || markupRate < 0) return { ok: false, error: "invalid_markup" };
  if (category && !CATEGORIES.includes(category as (typeof CATEGORIES)[number])) {
    return { ok: false, error: "invalid_category" };
  }

  const supabase = await createClient();
  // 唯一约束 pricing_rules_scope_uk 是表达式索引（coalesce(factory_id), coalesce(category)），
  // PostgREST 的 upsert(onConflict) 只能匹配普通列约束，会报
  // "there is no unique or exclusion constraint matching the ON CONFLICT specification"。
  // 所以先按同一范围查出已有规则：有则更新，无则新增。
  let find = supabase.from("pricing_rules").select("id").limit(1);
  find = factoryId ? find.eq("factory_id", factoryId) : find.is("factory_id", null);
  find = category ? find.eq("category", category) : find.is("category", null);
  const { data: existing, error: findError } = await find.maybeSingle();
  if (findError) return { ok: false, error: findError.message };

  const { error } = existing
    ? await supabase.from("pricing_rules").update({ markup_rate: markupRate }).eq("id", existing.id)
    : await supabase.from("pricing_rules").insert({ factory_id: factoryId, category, markup_rate: markupRate });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/[locale]/admin/pricing", "page");
  return { ok: true };
}

/** 删除加价规则。 */
export async function deletePricingRule(_prev: PricingActionResult, formData: FormData): Promise<PricingActionResult> {
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "invalid_id" };
  const supabase = await createClient();
  const { error } = await supabase.from("pricing_rules").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/[locale]/admin/pricing", "page");
  return { ok: true };
}

/** 新增汇率（quote: CNY/VND/IDR；rate 表示 1 USD 等于多少 quote 币种）。 */
export async function addFxRate(_prev: PricingActionResult, formData: FormData): Promise<PricingActionResult> {
  const quote = String(formData.get("quote") ?? "").trim().toUpperCase();
  const rate = num(formData.get("rate"));

  if (!["CNY", "VND", "IDR"].includes(quote)) return { ok: false, error: "invalid_quote" };
  if (rate === null || rate <= 0) return { ok: false, error: "invalid_rate" };

  const supabase = await createClient();
  const { error } = await supabase.from("fx_rates").insert({ quote, rate });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/[locale]/admin/pricing", "page");
  return { ok: true };
}
