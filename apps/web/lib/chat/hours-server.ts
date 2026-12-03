import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_HOURS, HOURS_SETTING_KEY, parseHours, type BusinessHours } from "./hours";

let cache: { at: number; h: BusinessHours } | null = null;
const TTL = 60_000;

/** 读取客服上班时间（app_settings 只有 admin 可读，这里用 service_role；读不到时用默认值） */
export async function loadBusinessHours(fresh = false): Promise<BusinessHours> {
  if (!fresh && cache && Date.now() - cache.at < TTL) return cache.h;
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("app_settings").select("value").eq("key", HOURS_SETTING_KEY).maybeSingle();
    const h = data ? parseHours(data.value) : DEFAULT_HOURS;
    cache = { at: Date.now(), h };
    return h;
  } catch {
    return DEFAULT_HOURS;
  }
}
