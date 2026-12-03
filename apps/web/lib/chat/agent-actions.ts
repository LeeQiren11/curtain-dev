"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import { chatAdmin, uploadChatImage } from "./server";
import { CHAT_BODY_MAX } from "./shared";

export type AgentResult = { ok: boolean; code?: string; at?: number };

const CHAT_ROLES = ["cs", "cs_lead", "admin"];

/**
 * 客服回复（文字和/或图片）。
 * 先用客服本人的身份确认能看到这个会话（RLS / fn_chat_visible），再上传图片到私有桶，
 * 最后经 fn_chat_agent_send 写入消息；未分配的会话由回复人接手。
 */
export async function agentReplyAction(_prev: AgentResult, fd: FormData): Promise<AgentResult> {
  const session = await getSession();
  if (!session || !CHAT_ROLES.includes(session.role)) return { ok: false, code: "forbidden_role" };
  const id = z.string().uuid().safeParse(fd.get("conversationId"));
  if (!id.success) return { ok: false, code: "invalid_input" };
  const body = String(fd.get("body") ?? "").trim().slice(0, CHAT_BODY_MAX);
  const image = fd.get("image");
  const file = image instanceof File && image.size > 0 ? image : null;
  if (!body && !file) return { ok: false, code: "message_empty" };

  const db = await createClient();
  const { data: visible } = await db.rpc("fn_chat_visible", { p_conversation_id: id.data });
  if (!visible) return { ok: false, code: "conversation_not_found" };

  let path: string | null = null;
  if (file) {
    const admin = chatAdmin();
    if (!admin) return { ok: false, code: "upload_failed" };
    try {
      path = await uploadChatImage(admin, id.data, file);
    } catch (e) {
      return { ok: false, code: e instanceof Error ? e.message : "upload_failed" };
    }
  }

  const res = await callRpc(db, "fn_chat_agent_send", {
    p_conversation_id: id.data,
    p_body: body,
    ...(path ? { p_image_path: path } : {}),
  });
  if (!res.ok) return { ok: false, code: res.code };
  revalidatePath("/[locale]/cs/inbox", "layout");
  return { ok: true, at: Date.now() };
}

/** 结束 / 重开 / 接手会话 */
export async function agentUpdateAction(fd: FormData): Promise<void> {
  const session = await getSession();
  if (!session || !CHAT_ROLES.includes(session.role)) return;
  const id = z.string().uuid().safeParse(fd.get("conversationId"));
  const action = z.enum(["close", "reopen", "claim"]).safeParse(fd.get("action"));
  if (!id.success || !action.success) return;
  const db = await createClient();
  await callRpc(db, "fn_chat_agent_update", { p_conversation_id: id.data, p_action: action.data });
  revalidatePath("/[locale]/cs/inbox", "layout");
}
