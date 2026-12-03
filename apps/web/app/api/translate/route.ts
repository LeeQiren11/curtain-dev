import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { safeTranslate } from "@/lib/translate";
import { glossaryFor } from "@/lib/translate/glossary";
import { badRequest, forbidden, tooMany, unauthorized } from "@/lib/security/http";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";

/**
 * 客服“翻译后发送”的预览接口（12.4）：只返回译文，由客服确认后再发送。
 * 订单号、金额等已在 safeTranslate 中用占位符保护。
 */
export const dynamic = "force-dynamic";

const lang = z.enum(["en", "zh", "vi", "id"]);
const bodySchema = z.object({ text: z.string().min(1).max(4000), from: z.union([lang, z.literal("auto")]), to: lang });

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  if (!["cs", "cs_lead", "admin"].includes(session.role)) return forbidden();
  if (!rateLimit(`tr:${session.userId}`, LIMITS.translate.limit, LIMITS.translate.windowMs)) return tooMany();

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const { text, from, to } = parsed.data;
  const r = await safeTranslate({ text, from, to, glossary: from === "auto" ? undefined : glossaryFor(from, to) });
  return NextResponse.json(r);
}
