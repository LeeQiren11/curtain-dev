import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isOnlineMethod, isProvider, PROVIDER_SPECS, type OnlineMethod, type ProviderId } from "../catalog";
import { antomGateway } from "./antom";
import { momoGateway } from "./momo";
import { stripeGateway } from "./stripe";
import type { Gateway, GatewayConfig } from "./types";
import { xenditGateway } from "./xendit";
import { zalopayGateway } from "./zalopay";

export const GATEWAYS: Record<ProviderId, Gateway> = {
  stripe: stripeGateway,
  xendit: xenditGateway,
  momo: momoGateway,
  zalopay: zalopayGateway,
  antom: antomGateway,
};

function strMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === "string" && x.trim()) out[k] = x.trim();
  }
  return out;
}

/** 必填字段齐全（非机密 + 密钥）才算“已配置” */
export function isConfigured(cfg: GatewayConfig): boolean {
  const spec = PROVIDER_SPECS[cfg.provider];
  const pub = spec.publicFields.filter((f) => f !== "domain");
  return pub.every((f) => cfg.publicConfig[f]) && spec.secretFields.every((f) => cfg.secrets[f]);
}

/** 读取全部渠道配置（含密钥，只能在服务端使用 service_role） */
export async function loadGatewayConfigs(admin: SupabaseClient = createAdminClient() as unknown as SupabaseClient): Promise<GatewayConfig[]> {
  const [{ data: rows }, { data: secrets }] = await Promise.all([
    admin.from("payment_gateways").select("provider, enabled, mode, methods, countries, charge_currency, public_config, sort").order("sort"),
    admin.from("payment_gateway_secrets").select("provider, secrets"),
  ]);
  const sec = new Map((secrets ?? []).map((s: { provider: string; secrets: unknown }) => [s.provider, strMap(s.secrets)]));
  return (rows ?? [])
    .filter((r: { provider: string }) => isProvider(r.provider))
    .map((r: { provider: string; enabled: boolean; mode: string; methods: string[] | null; countries: string[] | null;
      charge_currency: string; public_config: unknown; sort: number }) => ({
      provider: r.provider as ProviderId,
      enabled: r.enabled,
      mode: r.mode === "live" ? "live" : "test",
      methods: (r.methods ?? []).filter(isOnlineMethod),
      countries: r.countries ?? [],
      chargeCurrency: r.charge_currency === "USD" ? "USD" : "local",
      publicConfig: strMap(r.public_config),
      secrets: sec.get(r.provider) ?? {},
      sort: r.sort,
    }));
}

/** 某国家可用的在线付款方式 → 负责的渠道（按排序取第一个已启用且已配置的渠道） */
export function availableMethods(configs: GatewayConfig[], country: string): Map<OnlineMethod, GatewayConfig> {
  const out = new Map<OnlineMethod, GatewayConfig>();
  for (const cfg of [...configs].sort((a, b) => a.sort - b.sort)) {
    if (!cfg.enabled || !isConfigured(cfg)) continue;
    if (cfg.countries.length > 0 && !cfg.countries.includes(country)) continue;
    for (const m of cfg.methods) {
      if (!PROVIDER_SPECS[cfg.provider].methods.includes(m)) continue;
      // 越南钱包只收越南盾
      if ((cfg.provider === "momo" || cfg.provider === "zalopay") && country !== "VN") continue;
      if (!out.has(m)) out.set(m, cfg);
    }
  }
  return out;
}

export type { GatewayConfig } from "./types";
