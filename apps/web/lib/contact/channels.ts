import "server-only";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { COUNTRY_COOKIE } from "@/lib/i18n/config";
import type { ChannelKey } from "./order";

/** 有客服团队的国家（与 countries 表一致；新开国家时在这里加代码并在后台配渠道） */
export const SERVICE_COUNTRIES = ["VN", "MY", "ID", "TH"] as const;
export type ServiceCountry = (typeof SERVICE_COUNTRIES)[number];

export function isServiceCountry(v: unknown): v is ServiceCountry {
  return typeof v === "string" && (SERVICE_COUNTRIES as readonly string[]).includes(v);
}

/**
 * 访客所在国家：先看访客自己选的国家（COUNTRY Cookie），再看 Cloudflare 按 IP 给出的国家（cf-ipcountry）。
 * 两者都不是服务国家时返回 null，联系面板让访客自己选。
 */
export async function resolveVisitorCountry(): Promise<ServiceCountry | null> {
  const fromCookie = (await cookies()).get(COUNTRY_COOKIE)?.value?.toUpperCase();
  if (isServiceCountry(fromCookie)) return fromCookie;
  const fromIp = (await headers()).get("cf-ipcountry")?.toUpperCase();
  if (isServiceCountry(fromIp)) return fromIp;
  return null;
}

export type CountryChannels = Partial<Record<ServiceCountry, { channel: ChannelKey; value: string }[]>>;

/**
 * 各国的联系渠道（全部国家一次读出，面板里切换国家时不再请求）。
 * 渠道与链接来自 contact_channels，后台“客服联系方式”维护；数据库未配置或查询失败时返回空对象，
 * 页面不会因为联系按钮报错，面板里仍有站内在线咨询。
 */
export async function getContactChannels(): Promise<CountryChannels> {
  if (!isSupabaseConfigured()) return {};
  try {
    const db = await createClient();
    const { data, error } = await db
      .from("contact_channels")
      .select("country_code, channel, value, sort")
      .eq("enabled", true)
      .order("sort");
    if (error || !data) return {};
    const out: CountryChannels = {};
    for (const row of data) {
      if (!isServiceCountry(row.country_code) || typeof row.value !== "string" || row.channel === "webchat") continue;
      (out[row.country_code] ??= []).push({ channel: row.channel as ChannelKey, value: row.value });
    }
    return out;
  } catch {
    return {};
  }
}
