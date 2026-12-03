/**
 * 社交登录的纯函数（不读环境变量、不访问网络），便于单元测试。
 * 见 docs/SOCIAL-LOGIN.md 与迁移 0020。
 */

export const NATIVE_PROVIDERS = ["facebook", "google", "apple"] as const;
export const CUSTOM_OAUTH_PROVIDERS = ["wechat", "zalo"] as const;
export const SOCIAL_PROVIDERS = ["wechat", "whatsapp", "zalo", "facebook", "google", "apple"] as const;

export type NativeProvider = (typeof NATIVE_PROVIDERS)[number];
export type CustomOAuthProvider = (typeof CUSTOM_OAUTH_PROVIDERS)[number];
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];
/** 记在 social_identities 里的自建身份 */
export type CustomProvider = CustomOAuthProvider | "whatsapp";

export function isSocialProvider(v: unknown): v is SocialProvider {
  return typeof v === "string" && (SOCIAL_PROVIDERS as readonly string[]).includes(v);
}
export function isNativeProvider(v: unknown): v is NativeProvider {
  return typeof v === "string" && (NATIVE_PROVIDERS as readonly string[]).includes(v);
}
export function isCustomOAuthProvider(v: unknown): v is CustomOAuthProvider {
  return typeof v === "string" && (CUSTOM_OAUTH_PROVIDERS as readonly string[]).includes(v);
}

/** 登录成功后的站内跳转只接受本站相对路径（防开放重定向），不含语言前缀。 */
export function safeNext(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || s.length > 300) return null;
  if (/[\u0000-\u001f]/.test(s)) return null;
  return s;
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64url(a);
}

/** PKCE S256：base64url(sha256(verifier)) */
export async function pkceChallenge(verifier: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(d));
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 微信/Zalo/WhatsApp 不提供邮箱：给账号一个不会收信的内部邮箱，仅用于登录系统内部。 */
export const PLACEHOLDER_EMAIL_DOMAIN = "social.velunofabrics.com";

export async function placeholderEmail(provider: CustomProvider, uid: string): Promise<string> {
  return `${provider}-${(await sha256Hex(`${provider}:${uid}`)).slice(0, 24)}@${PLACEHOLDER_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith(`@${PLACEHOLDER_EMAIL_DOMAIN}`);
}

/**
 * 手机号规范化为国际格式纯数字（不带 +），如 "+84 90-123 4567" → "84901234567"。
 * 必须带国家区号（+ 或 00 开头），否则返回 null。
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim().replace(/[\s\-().]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (!s.startsWith("+")) return null;
  s = s.slice(1);
  if (!/^[1-9][0-9]{7,14}$/.test(s)) return null;
  return s;
}

export function otpCode(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0]! % 1_000_000).padStart(6, "0");
}

/** 进行中的第三方授权所用 Cookie（路径限定 /api/auth） */
export const FLOW_COOKIE = "vf_social";

/** 进行中的第三方授权（存在 httpOnly Cookie 里，10 分钟有效） */
export type SocialFlow = {
  p: CustomOAuthProvider;
  s: string; // state
  v?: string; // PKCE verifier（Zalo）
  n: string | null; // 登录后去哪
  m: "signin" | "link";
  l: string; // 语言
  w?: "mp" | "web"; // 微信：公众号网页授权 / 开放平台扫码
};

export function encodeFlow(f: SocialFlow): string {
  return b64url(new TextEncoder().encode(JSON.stringify(f)));
}

export function decodeFlow(raw: string | undefined | null): SocialFlow | null {
  if (!raw) return null;
  try {
    const bin = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
    const f = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as SocialFlow;
    if (!isCustomOAuthProvider(f.p) || typeof f.s !== "string" || (f.m !== "signin" && f.m !== "link")) return null;
    return { ...f, n: safeNext(f.n) };
  } catch {
    return null;
  }
}

export function isWeChatBrowser(userAgent: string | null | undefined): boolean {
  return !!userAgent && /MicroMessenger/i.test(userAgent);
}

/** 微信开放平台网站应用扫码登录 / 公众号网页授权 地址 */
export function wechatAuthorizeUrl(kind: "web" | "mp", appId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    appid: appId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: kind === "web" ? "snsapi_login" : "snsapi_userinfo",
    state,
  });
  const base = kind === "web" ? "https://open.weixin.qq.com/connect/qrconnect" : "https://open.weixin.qq.com/connect/oauth2/authorize";
  return `${base}?${q.toString()}#wechat_redirect`;
}

/** Zalo 社交登录 v4（PKCE） */
export function zaloAuthorizeUrl(appId: string, redirectUri: string, challenge: string, state: string): string {
  const q = new URLSearchParams({ app_id: appId, redirect_uri: redirectUri, code_challenge: challenge, state });
  return `https://oauth.zaloapp.com/v4/permission?${q.toString()}`;
}

/** 错误码（与 messages 的 social.errors.* 对齐） */
export const SOCIAL_ERRORS = [
  "cancelled",
  "failed",
  "expired",
  "signup_closed",
  "already_linked_other",
  "not_signed_in",
  "disabled",
  "unavailable",
] as const;
export type SocialError = (typeof SOCIAL_ERRORS)[number];
export function isSocialError(v: unknown): v is SocialError {
  return typeof v === "string" && (SOCIAL_ERRORS as readonly string[]).includes(v);
}
