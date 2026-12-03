import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { errorUrl, landingForCurrentUser, localeOf, siteUrl } from "@/lib/auth/social/server";
import { safeNext } from "@/lib/auth/social/pure";

/**
 * Facebook / Google / Apple 登录回调（Supabase 自带的第三方登录，PKCE）。
 * 同一个已验证邮箱由 Supabase 自动关联到已有账号；“我的账户”里点关联时走 linkIdentity。
 * 需要在 Supabase → Authentication → URL Configuration 的 Redirect URLs 加上本地址。
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const locale = localeOf(sp.get("locale"));
  const mode = sp.get("mode") === "link" ? "link" : "signin";
  const next = safeNext(sp.get("next"));

  const err = `${sp.get("error") ?? ""} ${sp.get("error_code") ?? ""} ${sp.get("error_description") ?? ""}`.toLowerCase();
  if (err.trim()) {
    if (err.includes("access_denied") || err.includes("cancel")) return NextResponse.redirect(errorUrl(locale, mode, "cancelled"));
    if (err.includes("identity_already_exists") || err.includes("already linked")) return NextResponse.redirect(errorUrl(locale, mode, "already_linked_other"));
    if (err.includes("signup") && err.includes("disabled")) return NextResponse.redirect(errorUrl(locale, mode, "signup_closed"));
    return NextResponse.redirect(errorUrl(locale, mode, "failed"));
  }

  const code = sp.get("code");
  if (!code) return NextResponse.redirect(errorUrl(locale, mode, "failed"));
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(errorUrl(locale, mode, "expired"));

  if (mode === "link") return NextResponse.redirect(siteUrl(locale, "/account", { social_linked: "1" }));
  const target = await landingForCurrentUser(locale, next);
  return NextResponse.redirect(target ?? errorUrl(locale, mode, "disabled"));
}
