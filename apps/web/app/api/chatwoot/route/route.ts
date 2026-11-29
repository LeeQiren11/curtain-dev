import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env.server";
import { verifyHexSignature } from "@/lib/security/hmac";
import { unauthorized } from "@/lib/security/http";

/**
 * Chatwoot Webhook（12.3、12.4）：
 *  - conversation_created → 按 locale / country_code 分配语言团队与客服；无匹配时回退 en → zh，再交 cs_lead；
 *  - message_created（客户发出）→ 语言与客服不同则翻译，译文作为私有备注挂在原消息下。
 * 签名错误返回 401（12.7）。
 * TODO(T17): 按所部署 Chatwoot 版本的 Webhook 签名格式核对此处的头名与签名算法（当前按 HMAC-SHA256(body) 实现）。
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-chatwoot-signature");
  if (!verifyHexSignature(serverEnv().CHATWOOT_WEBHOOK_SECRET, raw, sig)) return unauthorized();

  let event: string | undefined;
  try {
    event = (JSON.parse(raw) as { event?: string }).event;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  switch (event) {
    case "conversation_created":
      // TODO(T17): lib/chatwoot/router.ts —— 团队 team-vi / team-id / team-en / team-zh
      break;
    case "message_created":
      // TODO(T17): safeTranslate() + 私有备注，标注“机器翻译”
      break;
  }
  return NextResponse.json({ ok: true });
}
