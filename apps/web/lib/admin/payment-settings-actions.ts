"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isProvider, PROVIDER_SPECS, METHODS } from "@/lib/payments/catalog";
import { parseErrorCode } from "@/lib/rpc";
import type { AdminResult } from "./cms-actions";

/**
 * 后台“在线支付与税费”（admin 专用）：
 *   - 渠道配置与密钥 → fn_admin_save_gateway（密钥只写不读）
 *   - 付款方式手续费 → payment_method_fees（RLS：仅 admin 可写）
 *   - 国家税率 → countries.tax_label / tax_rate / tax_note（RLS：仅 admin 可写）
 */
async function requireAdmin(): Promise<SupabaseClient> {
  const s = await getSession();
  if (!s || s.role !== "admin") throw new Error("forbidden_role");
  return (await createClient()) as unknown as SupabaseClient;
}

function str(fd: FormData, k: string): string {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function num(fd: FormData, k: string): number | null {
  const v = str(fd, k);
  if (v === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function fail(e: unknown): AdminResult {
  const msg = e instanceof Error ? e.message : "";
  return { ok: false, code: /^[a-z_]+$/.test(msg) ? msg : "unknown_error" };
}

const PATH = "/[locale]/admin/online-payments";

export async function saveGatewayAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const db = await requireAdmin();
    const provider = str(fd, "provider");
    if (!isProvider(provider)) return { ok: false, code: "invalid_input" };
    const spec = PROVIDER_SPECS[provider];
    const methods = fd.getAll("methods").map(String).filter((m) => (spec.methods as string[]).includes(m));
    const countries = fd.getAll("countries").map(String).filter((c) => /^[A-Z]{2}$/.test(c));
    const pub: Record<string, string> = {};
    for (const f of spec.publicFields) {
      const v = str(fd, `public.${f}`);
      if (v) pub[f] = v;
    }
    const secrets: Record<string, string> = {};
    for (const f of spec.secretFields) {
      const v = str(fd, `secret.${f}`);
      if (v) secrets[f] = v;
    }
    const clear = fd.getAll("clear").map(String).filter((f) => spec.secretFields.includes(f));
    // 越南钱包只能按越南盾收款
    const charge = provider === "momo" || provider === "zalopay" ? "local" : str(fd, "charge_currency") === "USD" ? "USD" : "local";

    const { error } = await db.rpc("fn_admin_save_gateway", {
      p_provider: provider,
      p_enabled: fd.get("enabled") === "on",
      p_mode: str(fd, "mode") === "live" ? "live" : "test",
      p_methods: methods,
      p_countries: countries,
      p_charge_currency: charge,
      p_public: pub,
      p_secrets: secrets,
      p_clear: clear,
    });
    if (error) return { ok: false, code: parseErrorCode(error.message) };
    revalidatePath(PATH, "page");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveMethodFeesAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const db = await requireAdmin();
    const rows: { method: string; fee_percent: number; fee_fixed_usd: number; updated_at: string }[] = [];
    for (const m of ["bank_transfer", ...METHODS]) {
      if (!fd.has(`pct.${m}`)) continue;
      const pct = num(fd, `pct.${m}`);
      const fixed = num(fd, `fixed.${m}`);
      if (pct === null || fixed === null || pct >= 20) return { ok: false, code: "invalid_input" };
      rows.push({ method: m, fee_percent: Math.round(pct * 100) / 10000, fee_fixed_usd: Math.round(fixed * 100) / 100, updated_at: new Date().toISOString() });
    }
    for (const r of rows) {
      const { error } = await db.from("payment_method_fees").update(r).eq("method", r.method);
      if (error) return { ok: false, code: "save_failed" };
    }
    revalidatePath(PATH, "page");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveCountryTaxAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const db = await requireAdmin();
    const code = str(fd, "code");
    const rate = num(fd, "rate");
    if (!/^[A-Z]{2}$/.test(code) || rate === null || rate >= 100) return { ok: false, code: "invalid_input" };
    const { error } = await db.from("countries").update({
      tax_label: str(fd, "label") || null,
      tax_rate: Math.round(rate * 100) / 10000,
      tax_note: str(fd, "note") || null,
    }).eq("code", code);
    if (error) return { ok: false, code: "save_failed" };
    revalidatePath(PATH, "page");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
