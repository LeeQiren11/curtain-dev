import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { identifierHash } from "@/lib/chatwoot/identity";
import { clientIp, tooMany, unauthorized } from "@/lib/security/http";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";

/** Chatwoot 身份 HMAC（12.2）：只在服务端生成；只对已登录用户返回。 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!rateLimit(`cw-id:${clientIp(req)}`, LIMITS.chatIdentity.limit, LIMITS.chatIdentity.windowMs)) return tooMany();
  const session = await getSession();
  if (!session) return unauthorized();
  return NextResponse.json({ identifier: session.userId, identifier_hash: identifierHash(session.userId) });
}
