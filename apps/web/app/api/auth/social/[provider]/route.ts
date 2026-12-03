import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { appBaseUrl } from "@/lib/env.server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { enabledProviders, errorUrl, localeOf, siteUrl, wechatConfig, zaloConfig } from "@/lib/auth/social/server";
import {
  FLOW_COOKIE,
  encodeFlow,
  isCustomOAuthProvider,
  isNativeProvider,
  isSocialProvider,
  isWeChatBrowser,
  pkceChallenge,
  randomToken,
  safeNext,
  wechatAuthorizeUrl,
  zaloAuthorizeUrl,
  type SocialFlow,
} from "@/lib/auth/social/pure";

/**
 * 社交登录入口：GET /api/auth/social/{provider}?locale=zh&next=/orders&mode=signin|link
 * Facebook/Google/Apple 交给 Supabase；微信/Zalo 由本站跳转授权，回调见 ./callback。
 * WhatsApp 不走这里（验证码表单在 /login/whatsapp）。
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const sp = request.nextUrl.searchParams;
  const locale = localeOf(sp.get("locale"));
  const mode = sp.get("mode") === "link" ? "link" : "signin";
  const next = safeNext(sp.get("next"));
  const ua = request.headers.get("user-agent");

  if (!isSocialProvider(provider) || provider === "whatsapp") return NextResponse.redirect(errorUrl(locale, mode, "unavailable"));
  if (!isSupabaseConfigured()) return NextResponse.redirect(errorUrl(locale, mode, "unavailable"));
  if (!(await enabledProviders(ua)).includes(provider)) return NextResponse.redirect(errorUrl(locale, mode, "unavailable"));

  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for") ?? "unknown";
  if (!rateLimit(`auth:social:${ip}`, LIMITS.auth.limit * 2, LIMITS.auth.windowMs)) {
    return NextResponse.redirect(errorUrl(locale, mode, "failed"));
  }

  if (isNativeProvider(provider)) {
    const supabase = await createClient();
    const q = new URLSearchParams({ locale, mode });
    if (next) q.set("next", next);
    const redirectTo = `${appBaseUrl()}/api/auth/callback?${q.toString()}`;
    if (mode === "link") {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return NextResponse.redirect(siteUrl(locale, "/login"));
      const { data, error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo, skipBrowserRedirect: true } });
      if (error || !data?.url) return NextResponse.redirect(errorUrl(locale, mode, "failed"));
      return NextResponse.redirect(data.url);
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo, skipBrowserRedirect: true, scopes: provider === "facebook" ? "email public_profile" : undefined },
    });
    if (error || !data?.url) return NextResponse.redirect(errorUrl(locale, mode, "failed"));
    return NextResponse.redirect(data.url);
  }

  if (!isCustomOAuthProvider(provider)) return NextResponse.redirect(errorUrl(locale, mode, "unavailable"));

  const state = randomToken(16);
  const flow: SocialFlow = { p: provider, s: state, n: next, m: mode, l: locale };
  const callback = `${appBaseUrl()}/api/auth/social/${provider}/callback`;
  let target: string;

  if (provider === "wechat") {
    const wx = wechatConfig();
    // 在微信里打开且配了公众号：用公众号网页授权（不用扫码）；否则用开放平台扫码
    const kind = isWeChatBrowser(ua) && wx.mp ? "mp" : wx.web ? "web" : null;
    if (!kind) return NextResponse.redirect(errorUrl(locale, mode, "unavailable"));
    flow.w = kind;
    target = wechatAuthorizeUrl(kind, (kind === "mp" ? wx.mp : wx.web)!.appId, callback, state);
  } else {
    const z = zaloConfig();
    if (!z) return NextResponse.redirect(errorUrl(locale, mode, "unavailable"));
    flow.v = randomToken(32);
    target = zaloAuthorizeUrl(z.appId, callback, await pkceChallenge(flow.v), state);
  }

  const jar = await cookies();
  jar.set(FLOW_COOKIE, encodeFlow(flow), {
    httpOnly: true,
    secure: appBaseUrl().startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 600,
  });
  return NextResponse.redirect(target);
}
