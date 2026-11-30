import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { COUNTRY_COOKIE } from "@/lib/i18n/config";
import type { ChannelKey, ContactChannel } from "./order";

/**
 * 读取当前国家的联系渠道（手册 10.7、A8）。
 *
 * 渠道与链接来自 contact_channels，不写死在代码里；未选国家时返回空数组，
 * 由 FloatingContact 只显示网页聊天。数据库未配置或查询失败时同样返回空数组，
 * 页面不应因为联系按钮而整页报错。
 */
export async function getContactChannels(): Promise<ContactChannel[]> {
  if (!isSupabaseConfigured()) return [];

  const country = (await cookies()).get(COUNTRY_COOKIE)?.value;
  if (!country) return [];

  const db = await createClient();
  const { data, error } = await db
    .from("contact_channels")
    .select("channel, value, sort")
    .eq("country_code", country)
    .eq("enabled", true)
    .order("sort");

  if (error || !data) return [];

  return data
    .filter((row): row is { channel: ChannelKey; value: string; sort: number } =>
      typeof row.value === "string" && row.value.length > 0 && row.channel !== "webchat",
    )
    .map((row) => ({ channel: row.channel, value: row.value }));
}
