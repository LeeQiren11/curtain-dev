import "server-only";
import { requireEnv } from "@/lib/env.server";
import { hmacSha256Hex } from "@/lib/security/hmac";

/** Chatwoot 身份校验 HMAC（12.2）：只能在服务端生成。 */
export function identifierHash(identifier: string): string {
  return hmacSha256Hex(requireEnv("CHATWOOT_IDENTITY_SECRET"), identifier);
}
