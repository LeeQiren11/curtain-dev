"use server";

import { redirect } from "@/lib/i18n/navigation";
import { isSupabaseConfigured } from "@/lib/env.public";
import { appBaseUrl } from "@/lib/env.server";
import { createClient } from "@/lib/supabase/server";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { isRole, ROLE_HOME } from "./roles";
import type { Locale } from "@/lib/i18n/config";

/**
 * 登录成功后按角色跳转到各自入口（T04）。
 * 角色通过 RPC auth_role() 获取（security definer），不信任前端。
 * 错误码与 messages 的 errors.* 对齐，页面用 t(`errors.${code}`) 展示。
 */
export type AuthActionResult = { error: string } | { success: true };

/**
 * 邮件里的链接（注册确认、重置密码）回到本站的地址。
 * 链接带 PKCE code，由 /api/auth/callback 换成登录会话；mode=recovery 时再进“设置新密码”页。
 * 需要 Supabase → Authentication → URL Configuration 的 Redirect URLs 包含 {APP_BASE_URL}/api/auth/callback
 * （社交登录已要求加这一条）；没加时 Supabase 会退回 Site URL，行为与以前相同。
 */
function emailRedirect(locale: Locale, mode: "signin" | "recovery"): string {
  return `${appBaseUrl()}/api/auth/callback?${new URLSearchParams({ locale, mode }).toString()}`;
}

function mapAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials") || m.includes("invalid credentials")) return "invalid_credentials";
  if (m.includes("email not confirmed")) return "email_not_confirmed";
  if (m.includes("already registered") || m.includes("already been registered")) return "email_exists";
  if (m.includes("password should be at least") || m.includes("password is too short")) return "password_too_short";
  if (m.includes("unable to validate email") || m.includes("email")) return "invalid_email";
  return "unknown_error";
}

export async function signInAction(
  _locale: Locale,
  _prev: AuthActionResult,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "invalid_credentials" };

  if (!isSupabaseConfigured()) return { error: "service_unavailable" };

  // 14.4：按邮箱限流，防止撞库
  if (!rateLimit(`auth:in:${email.toLowerCase()}`, LIMITS.auth.limit, LIMITS.auth.windowMs)) {
    return { error: "rate_limited" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: mapAuthError(error.message) };
  if (!data.user) return { error: "unknown_error" };

  // 登录后查角色并跳转到对应入口；账号停用（is_active=false）时 auth_role() 返回 null
  const { data: role } = await supabase.rpc("auth_role");
  if (!isRole(role)) return { error: "invalid_credentials" };

  redirect({ href: ROLE_HOME[role], locale: _locale });
  return { error: "unknown_error" };
}

export async function signUpAction(
  _locale: Locale,
  _prev: AuthActionResult,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();

  if (password.length < 8) return { error: "password_too_short" };
  if (!email) return { error: "invalid_email" };

  if (!isSupabaseConfigured()) return { error: "service_unavailable" };

  // 14.4：按邮箱限流，防止批量注册
  if (!rateLimit(`auth:up:${email.toLowerCase()}`, LIMITS.auth.limit, LIMITS.auth.windowMs)) {
    return { error: "rate_limited" };
  }

  const supabase = await createClient();
  // 注册时把 full_name / locale 写入 raw_user_meta_data，由 fn_handle_new_user 触发器建 profile（角色固定 customer）
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName || undefined, locale: _locale },
      emailRedirectTo: emailRedirect(_locale, "signin"),
    },
  });
  if (error) return { error: mapAuthError(error.message) };

  // 邮箱确认开启时没有 session：告诉客户“确认邮件已发出”（不是报错）；否则视为已登录，跳到客户入口
  if (!data.session) {
    return { success: true };
  }
  redirect({ href: ROLE_HOME.customer, locale: _locale });
  return { error: "unknown_error" };
}

export async function resetPasswordAction(
  _locale: Locale,
  _prev: AuthActionResult,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "invalid_email" };

  if (!isSupabaseConfigured()) return { error: "service_unavailable" };

  // 14.4：按邮箱限流，防止被当作邮件轰炸入口
  if (!rateLimit(`auth:reset:${email.toLowerCase()}`, LIMITS.auth.limit, LIMITS.auth.windowMs)) {
    return { error: "rate_limited" };
  }

  const supabase = await createClient();
  // 找回密码：一律返回成功文案，不向未注册邮箱泄露是否存在该账号
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: emailRedirect(_locale, "recovery") });
  if (error) return { error: mapAuthError(error.message) };
  return { success: true };
}

/**
 * 设置新密码（/reset-password）：用户点重置邮件里的链接后已处于登录状态，在这里改密码，
 * 改完按角色进入各自入口。没有会话（链接过期或换了浏览器）时提示重新申请。
 */
export async function updatePasswordAction(
  _locale: Locale,
  _prev: AuthActionResult,
  formData: FormData,
): Promise<AuthActionResult> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) return { error: "password_too_short" };
  if (password !== confirm) return { error: "password_mismatch" };
  if (!isSupabaseConfigured()) return { error: "service_unavailable" };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "reset_link_expired" };
  if (!rateLimit(`auth:pw:${auth.user.id}`, LIMITS.auth.limit, LIMITS.auth.windowMs)) return { error: "rate_limited" };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const m = error.message.toLowerCase();
    if (m.includes("different from the old")) return { error: "password_same_as_old" };
    if (m.includes("weak") || m.includes("pwned") || m.includes("leaked")) return { error: "password_weak" };
    return { error: mapAuthError(error.message) };
  }

  const { data: role } = await supabase.rpc("auth_role");
  if (!isRole(role)) {
    await supabase.auth.signOut();
    return { error: "invalid_credentials" };
  }
  redirect({ href: ROLE_HOME[role], locale: _locale });
  return { success: true };
}

/** 退出登录：清除会话后回到首页（全站与后台共用）。 */
export async function signOutAction(): Promise<void> {
  const { getLocale } = await import("next-intl/server");
  const locale = (await getLocale()) as Locale;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect({ href: "/", locale });
}

/**
 * 后台登录（/admin/login）：客户以外的角色从这里登录，按角色进入各自的工作台。
 * 客户账号在这里登录会被拒绝并立即退出，提示去前台登录。
 */
export async function staffSignInAction(
  _locale: Locale,
  _prev: AuthActionResult,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "invalid_credentials" };
  if (!isSupabaseConfigured()) return { error: "service_unavailable" };
  if (!rateLimit(`auth:staff:${email.toLowerCase()}`, LIMITS.auth.limit, LIMITS.auth.windowMs)) {
    return { error: "rate_limited" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: mapAuthError(error.message) };
  if (!data.user) return { error: "unknown_error" };

  const { data: role } = await supabase.rpc("auth_role");
  if (!isRole(role)) return { error: "invalid_credentials" };
  if (role === "customer") {
    await supabase.auth.signOut();
    return { error: "staff_only" };
  }
  redirect({ href: "/admin", locale: _locale });
  return { error: "unknown_error" };
}
