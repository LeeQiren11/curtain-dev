import "server-only";
import { isSupabaseConfigured, publicEnv } from "@/lib/env.public";
import { appBaseUrl, serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ENTRY_LOCKDOWN } from "@/lib/stage/entry";
import { isRole, ROLE_HOME, type Role } from "@/lib/auth/roles";
import { getPathname } from "@/lib/i18n/navigation";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import {
  NATIVE_PROVIDERS,
  isWeChatBrowser,
  placeholderEmail,
  type CustomProvider,
  type NativeProvider,
  type SocialError,
  type SocialProvider,
} from "./pure";

/**
 * 社交登录服务端逻辑（迁移 0020，docs/SOCIAL-LOGIN.md）。
 * 按钮只在对应账号已配置时出现：
 *   - Facebook/Google/Apple：读取 Supabase 的 /auth/v1/settings，后台打开开关就自动出现；
 *   - 微信/Zalo/WhatsApp：网站的环境变量（密钥）填好就出现。
 */

const has = (...v: (string | undefined)[]) => v.every((x) => !!x && x.trim() !== "");

export function wechatConfig(): { web: { appId: string; secret: string } | null; mp: { appId: string; secret: string } | null } {
  const e = serverEnv();
  return {
    web: has(e.WECHAT_APP_ID, e.WECHAT_APP_SECRET) ? { appId: e.WECHAT_APP_ID!, secret: e.WECHAT_APP_SECRET! } : null,
    mp: has(e.WECHAT_MP_APP_ID, e.WECHAT_MP_APP_SECRET) ? { appId: e.WECHAT_MP_APP_ID!, secret: e.WECHAT_MP_APP_SECRET! } : null,
  };
}

export function zaloConfig(): { appId: string; secret: string } | null {
  const e = serverEnv();
  return has(e.ZALO_APP_ID, e.ZALO_APP_SECRET) ? { appId: e.ZALO_APP_ID!, secret: e.ZALO_APP_SECRET! } : null;
}

export function whatsappConfig(): { phoneNumberId: string; token: string; template: string; lang: string } | null {
  const e = serverEnv();
  if (!has(e.WHATSAPP_PHONE_NUMBER_ID, e.WHATSAPP_ACCESS_TOKEN, e.WHATSAPP_OTP_TEMPLATE)) return null;
  return { phoneNumberId: e.WHATSAPP_PHONE_NUMBER_ID!, token: e.WHATSAPP_ACCESS_TOKEN!, template: e.WHATSAPP_OTP_TEMPLATE!, lang: e.WHATSAPP_OTP_LANG };
}

// Supabase 里已开启的第三方登录，缓存 5 分钟
let nativeCache: { at: number; list: NativeProvider[] } | null = null;

export async function enabledNativeProviders(): Promise<NativeProvider[]> {
  if (!isSupabaseConfigured()) return [];
  if (nativeCache && Date.now() - nativeCache.at < 5 * 60_000) return nativeCache.list;
  try {
    const res = await fetch(`${publicEnv.supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: publicEnv.supabaseAnonKey },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`settings_${res.status}`);
    const body = (await res.json()) as { external?: Record<string, boolean> };
    const list = NATIVE_PROVIDERS.filter((p) => body.external?.[p] === true);
    nativeCache = { at: Date.now(), list };
    return list;
  } catch {
    // 查不到时不显示，下次请求再试（缓存 30 秒，避免每次都等超时）
    nativeCache = { at: Date.now() - 4.5 * 60_000, list: nativeCache?.list ?? [] };
    return nativeCache.list;
  }
}

/** 当前请求可用的登录方式，按页面显示顺序 */
export async function enabledProviders(userAgent: string | null): Promise<SocialProvider[]> {
  const native = await enabledNativeProviders();
  const wx = wechatConfig();
  const list: SocialProvider[] = [];
  if (wx.web || (wx.mp && isWeChatBrowser(userAgent))) list.push("wechat");
  if (whatsappConfig()) list.push("whatsapp");
  if (zaloConfig()) list.push("zalo");
  for (const p of native) list.push(p);
  return list;
}

export function localeOf(raw: unknown): Locale {
  return isLocale(raw) ? raw : DEFAULT_LOCALE;
}

/** 站内绝对地址（带语言前缀） */
export function siteUrl(locale: Locale, href: string, query?: Record<string, string>): string {
  const path = getPathname({ href, locale });
  const q = query ? `?${new URLSearchParams(query).toString()}` : "";
  return `${appBaseUrl()}${path}${q}`;
}

export function errorUrl(locale: Locale, mode: "signin" | "link", code: SocialError): string {
  return mode === "link" ? siteUrl(locale, "/account", { social_error: code }) : siteUrl(locale, "/login", { social_error: code });
}

/** 登录后按角色跳转；账号停用时退出并返回 null */
export async function landingForCurrentUser(locale: Locale, next: string | null): Promise<string | null> {
  const supabase = await createClient();
  const { data: role } = await supabase.rpc("auth_role");
  if (!isRole(role)) {
    await supabase.auth.signOut();
    return null;
  }
  const r = role as Role;
  // 只有客户可以跳到自己指定的前台页面；员工一律进后台
  return siteUrl(locale, r === "customer" && next ? next : ROLE_HOME[r]);
}

export type SocialProfile = {
  provider: CustomProvider;
  uid: string;
  name?: string | null;
  avatar?: string | null;
};

export type CompleteResult = { ok: true; linked?: boolean } | { ok: false; error: SocialError };

/**
 * 微信/Zalo/WhatsApp 验证通过后：
 *   - mode=link：挂到当前登录账号下（已被别的账号使用则拒绝）；
 *   - 已关联过：直接登录那个账号；
 *   - 当前已登录：自动关联到当前账号；
 *   - 否则新建客户账号（阶段 A 关闭注册时拒绝）。
 * 登录用 service_role 生成一次性登录凭证，再在当前请求里换成会话 Cookie，不发任何邮件。
 */
export async function completeSocialLogin(profile: SocialProfile, mode: "signin" | "link", locale: Locale): Promise<CompleteResult> {
  const admin = createAdminClient();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const current = auth.user;

  const { data: existing, error: findErr } = await admin
    .from("social_identities")
    .select("id, user_id")
    .eq("provider", profile.provider)
    .eq("provider_uid", profile.uid)
    .maybeSingle();
  if (findErr) return { ok: false, error: "failed" };

  const meta = {
    display_name: profile.name?.slice(0, 120) || null,
    avatar_url: profile.avatar && /^https:\/\//.test(profile.avatar) ? profile.avatar.slice(0, 500) : null,
    last_login_at: new Date().toISOString(),
  };

  // 关联到当前账号（主动关联，或已登录时用第三方再登录一次）
  if (current && (mode === "link" || !existing)) {
    if (existing && existing.user_id !== current.id) return { ok: false, error: "already_linked_other" };
    if (!existing) {
      // 同一账号同一平台只保留一个：换绑时替换旧记录
      await admin.from("social_identities").delete().eq("user_id", current.id).eq("provider", profile.provider);
      const { error } = await admin.from("social_identities").insert({ provider: profile.provider, provider_uid: profile.uid, user_id: current.id, ...meta });
      if (error) return { ok: false, error: "failed" };
    }
    return { ok: true, linked: true };
  }
  if (mode === "link") return { ok: false, error: "not_signed_in" };

  let userId = existing?.user_id ?? null;
  let email: string | null = null;

  if (!userId) {
    if (ENTRY_LOCKDOWN) return { ok: false, error: "signup_closed" };
    email = await placeholderEmail(profile.provider, profile.uid);
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: meta.display_name ?? undefined, locale, avatar_url: meta.avatar_url ?? undefined, signup_provider: profile.provider },
    });
    if (error || !created.user) return { ok: false, error: "failed" };
    userId = created.user.id;
    const { error: insErr } = await admin.from("social_identities").insert({ provider: profile.provider, provider_uid: profile.uid, user_id: userId, ...meta });
    if (insErr) {
      // 并发重复登录：另一请求已建好关联，删掉刚建的空账号，改用已有的
      await admin.auth.admin.deleteUser(userId);
      const { data: again } = await admin.from("social_identities").select("user_id").eq("provider", profile.provider).eq("provider_uid", profile.uid).maybeSingle();
      if (!again) return { ok: false, error: "failed" };
      userId = again.user_id;
      email = null;
    }
  } else {
    await admin.from("social_identities").update(meta).eq("id", existing!.id);
  }

  if (!email) {
    const { data: u, error } = await admin.auth.admin.getUserById(userId);
    if (error || !u.user?.email) return { ok: false, error: "failed" };
    email = u.user.email;
  }

  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkErr || !tokenHash) return { ok: false, error: "failed" };
  const { error: otpErr } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
  if (otpErr) return { ok: false, error: "failed" };
  return { ok: true };
}

/** 账户页：当前用户已关联的登录方式 */
export async function linkedProviders(): Promise<Set<SocialProvider>> {
  const out = new Set<SocialProvider>();
  if (!isSupabaseConfigured()) return out;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  for (const i of auth.user?.identities ?? []) {
    if ((NATIVE_PROVIDERS as readonly string[]).includes(i.provider)) out.add(i.provider as SocialProvider);
  }
  const { data } = await supabase.from("social_identities").select("provider");
  for (const r of data ?? []) out.add(r.provider as SocialProvider);
  return out;
}
