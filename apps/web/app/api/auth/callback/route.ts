import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { errorUrl, landingForCurrentUser, localeOf, siteUrl } from "@/lib/auth/social/server";
import { safeNext } from "@/lib/auth/social/pure";

/**
 * Facebook / Google / Apple 登录回调（Supabase 自带的第三方登录，PKCE）；
 * 也用于注册确认邮件（mode=signin）与重置密码邮件（mode=recovery）的链接。
 * 同一个已验证邮箱由 Supabase 自动关联到已有账号；“我的账户”里点关联时走 linkIdentity。
 * 需要在 Supabase → Authentication → URL Configuration 的 Redirect URLs 加上本地址。
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const locale = localeOf(sp.get("locale"));
  const rawMode = sp.get("mode");
  // recovery：重置密码邮件的链接（见 lib/auth/actions.ts 的 emailRedirect）
  const recovery = rawMode === "recovery";
  const mode = rawMode === "link" ? "link" : "signin";
  const next = safeNext(sp.get("next"));
  const recoveryFail = () => NextResponse.redirect(siteUrl(locale, "/reset-password"));

  const err = `${sp.get("error") ?? ""} ${sp.get("error_code") ?? ""} ${sp.get("error_description") ?? ""}`.toLowerCase();
  if (err.trim()) {
    if (recovery) return recoveryFail();
    if (err.includes("access_denied") || err.includes("cancel")) return NextResponse.redirect(errorUrl(locale, mode, "cancelled"));
    if (err.includes("identity_already_exists") || err.includes("already linked")) return NextResponse.redirect(errorUrl(locale, mode, "already_linked_other"));
    if (err.includes("signup") && err.includes("disabled")) return NextResponse.redirect(errorUrl(locale, mode, "signup_closed"));
    return NextResponse.redirect(errorUrl(locale, mode, "failed"));
  }

  const code = sp.get("code");
  if (!code) return recovery ? recoveryFail() : NextResponse.redirect(errorUrl(locale, mode, "failed"));
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return recovery ? recoveryFail() : NextResponse.redirect(errorUrl(locale, mode, "expired"));

  // 重置密码：不论什么角色，先去设置新密码
  if (recovery) return NextResponse.redirect(siteUrl(locale, "/reset-password"));

  if (mode === "link") return NextResponse.redirect(siteUrl(locale, "/account", { social_linked: "1" }));
  const target = await landingForCurrentUser(locale, next);
  return NextResponse.redirect(target ?? errorUrl(locale, mode, "disabled"));
}
