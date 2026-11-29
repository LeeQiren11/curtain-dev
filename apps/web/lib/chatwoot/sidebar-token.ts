import "server-only";
import { requireEnv } from "@/lib/env.server";
import { hmacSha256Hex, safeEqual } from "@/lib/security/hmac";

/**
 * 客服侧栏 /cs/sidebar 的短时效签名令牌（12.5）。格式：base64url(payload).hex(hmac)
 * TODO(T17): 令牌由谁签发（Chatwoot Dashboard App 的上下文如何传入）在 T17 落地时确定。
 */
type Payload = { conversation_id: string; exp: number };

export function signSidebarToken(conversationId: string, ttlSeconds = 300): string {
  const payload: Payload = { conversation_id: conversationId, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmacSha256Hex(requireEnv("CS_SIDEBAR_SIGNING_SECRET"), body)}`;
}

export function verifySidebarToken(token: string | null | undefined): Payload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  if (!safeEqual(hmacSha256Hex(requireEnv("CS_SIDEBAR_SIGNING_SECRET"), body), sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    return p.exp > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}
