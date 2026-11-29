"use server";

import { createClient } from "@/lib/supabase/server";
import { isLocale } from "@/lib/i18n/config";

/**
 * 语言 / 国家偏好写回（T06）。
 * - setLocale：已登录时把当前语言写回 profiles.locale（未登录静默忽略，Cookie 由 next-intl 负责）。
 * - setCountry：选择国家后写回 profiles.country_code。
 * 两个函数都只更新当前登录用户自己的 profile，靠 RLS（profiles 自更新策略）兜底。
 */

export async function setProfileLocale(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return; // 未登录：只靠 Cookie，不写库
  await supabase.from("profiles").update({ locale }).eq("id", user.id);
}

export async function setProfileCountry(countryCode: string): Promise<void> {
  if (!/^[A-Z]{2}$/.test(countryCode)) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return; // 未登录：只靠 Cookie，不写库
  await supabase.from("profiles").update({ country_code: countryCode }).eq("id", user.id);
}
