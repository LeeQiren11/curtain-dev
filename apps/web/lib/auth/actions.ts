"use server";

import { redirect } from "@/lib/i18n/navigation";
import { isSupabaseConfigured } from "@/lib/env.public";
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
    options: { data: { full_name: fullName || undefined, locale: _locale } },
  });
  if (error) return { error: mapAuthError(error.message) };

  // 若邮箱确认开启（data.user 为 null 且 session 为 null），提示去邮箱确认；否则视为已登录，跳到客户入口
  if (!data.session) {
    return { error: "email_not_confirmed" };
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
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) return { error: mapAuthError(error.message) };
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
