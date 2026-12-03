import "server-only";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { COUNTRY_COOKIE } from "@/lib/i18n/config";

/** 已开放国家的币种与最新汇率（fn_public_fx_rates；没有汇率的国家 rate 为 null） */
export type CountryFx = { country: string; currency: string; rate: number | null; at: string | null };

export async function loadCountryFx(): Promise<CountryFx[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const db = await createClient();
    const { data, error } = await db.rpc("fn_public_fx_rates");
    if (error || !data) return [];
    return data.map((r) => ({
      country: r.country_code,
      currency: r.currency,
      rate: r.rate === null ? null : Number(r.rate),
      at: r.effective_at,
    }));
  } catch {
    return [];
  }
}

/**
 * 访客国家：登录客户资料里的国家 → 访客自己选的国家（COUNTRY Cookie）→ Cloudflare 按 IP 判断（cf-ipcountry）。
 * 只返回已开放的国家，否则 null（页面只显示 USD）。
 */
export async function resolveCountryFx(all: CountryFx[], profileCountry?: string | null): Promise<CountryFx | null> {
  const open = new Map(all.map((c) => [c.country, c]));
  const candidates = [
    profileCountry?.toUpperCase(),
    (await cookies()).get(COUNTRY_COOKIE)?.value?.toUpperCase(),
    (await headers()).get("cf-ipcountry")?.toUpperCase(),
  ];
  for (const c of candidates) {
    const hit = c ? open.get(c) : undefined;
    if (hit && hit.rate) return hit;
  }
  return null;
}
