import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import {
  completeSocialLogin,
  errorUrl,
  landingForCurrentUser,
  localeOf,
  siteUrl,
  wechatConfig,
  zaloConfig,
  type SocialProfile,
} from "@/lib/auth/social/server";
import { appBaseUrl } from "@/lib/env.server";
import { FLOW_COOKIE, decodeFlow } from "@/lib/auth/social/pure";

/**
 * 微信 / Zalo 授权回调：校验 state → 用 code 换取用户 → 登录或关联（迁移 0020）。
 * 第三方接口的密钥只在服务端使用，不出现在浏览器里。
 */
export const dynamic = "force-dynamic";

type WxToken = { access_token?: string; openid?: string; unionid?: string; errcode?: number };
type WxUser = { nickname?: string; headimgurl?: string; unionid?: string; errcode?: number };

async function wechatProfile(kind: "web" | "mp", code: string): Promise<SocialProfile | null> {
  const wx = wechatConfig();
  const cfg = kind === "mp" ? wx.mp : wx.web;
  if (!cfg) return null;
  const tq = new URLSearchParams({ appid: cfg.appId, secret: cfg.secret, code, grant_type: "authorization_code" });
  const tok = (await (await fetch(`https://api.weixin.qq.com/sns/oauth2/access_token?${tq}`, { signal: AbortSignal.timeout(8000) })).json()) as WxToken;
  if (!tok.access_token || !tok.openid) return null;
  const uq = new URLSearchParams({ access_token: tok.access_token, openid: tok.openid, lang: "zh_CN" });
  const user = (await (await fetch(`https://api.weixin.qq.com/sns/userinfo?${uq}`, { signal: AbortSignal.timeout(8000) })).json()) as WxUser;
  // 用 unionid 识别同一个人（网站扫码与公众号登录是同一账号），没有 unionid 时退回 openid
  const unionid = user.unionid || tok.unionid;
  return {
    provider: "wechat",
    uid: unionid ? `u:${unionid}` : `o:${cfg.appId}:${tok.openid}`,
    name: user.errcode ? null : user.nickname,
    avatar: user.headimgurl?.replace(/^http:\/\//, "https://") ?? null,
  };
}

type ZaloToken = { access_token?: string; error?: number };
type ZaloUser = { id?: string; name?: string; picture?: { data?: { url?: string } }; error?: number };

async function zaloProfile(code: string, verifier: string): Promise<SocialProfile | null> {
  const z = zaloConfig();
  if (!z) return null;
  const res = await fetch("https://oauth.zaloapp.com/v4/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", secret_key: z.secret },
    body: new URLSearchParams({ code, app_id: z.appId, grant_type: "authorization_code", code_verifier: verifier }),
    signal: AbortSignal.timeout(8000),
  });
  const tok = (await res.json()) as ZaloToken;
  if (!tok.access_token) return null;
  const me = (await (
    await fetch(`https://graph.zalo.me/v2.0/me?fields=id,name,picture`, {
      headers: { access_token: tok.access_token },
      signal: AbortSignal.timeout(8000),
    })
  ).json()) as ZaloUser;
  if (!me.id || me.error) return null;
  return { provider: "zalo", uid: me.id, name: me.name, avatar: me.picture?.data?.url ?? null };
}

export async function GET(request: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const sp = request.nextUrl.searchParams;
  const jar = await cookies();
  const flow = decodeFlow(jar.get(FLOW_COOKIE)?.value);
  jar.set(FLOW_COOKIE, "", { path: "/api/auth", maxAge: 0, httpOnly: true, secure: appBaseUrl().startsWith("https://"), sameSite: "lax" });

  const locale = localeOf(flow?.l);
  const mode = flow?.m ?? "signin";
  if (!flow || flow.p !== provider || !sp.get("state") || sp.get("state") !== flow.s) {
    return NextResponse.redirect(errorUrl(locale, mode, "expired"));
  }
  const code = sp.get("code");
  // 用户在授权页点了取消：微信不带 code 回来，Zalo 带 error
  if (!code) return NextResponse.redirect(errorUrl(locale, mode, "cancelled"));

  let profile: SocialProfile | null = null;
  try {
    profile = provider === "wechat" ? await wechatProfile(flow.w ?? "web", code) : provider === "zalo" && flow.v ? await zaloProfile(code, flow.v) : null;
  } catch {
    profile = null;
  }
  if (!profile) return NextResponse.redirect(errorUrl(locale, mode, "failed"));

  const result = await completeSocialLogin(profile, mode, locale);
  if (!result.ok) return NextResponse.redirect(errorUrl(locale, mode, result.error));
  if (result.linked && mode === "link") return NextResponse.redirect(siteUrl(locale, "/account", { social_linked: provider }));
  const target = await landingForCurrentUser(locale, flow.n);
  return NextResponse.redirect(target ?? errorUrl(locale, mode, "disabled"));
}
