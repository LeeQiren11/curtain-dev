import { createHmac, timingSafeEqual } from "node:crypto";

export function hmacSha256Hex(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/** 常量时间比较，防止时序攻击 */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** 校验 hex 签名（可带 "sha256=" 前缀） */
export function verifyHexSignature(secret: string | undefined, payload: string, signature: string | null): boolean {
  if (!secret || !signature) return false;
  const sig = signature.replace(/^sha256=/, "").trim();
  return safeEqual(hmacSha256Hex(secret, payload), sig);
}
