"use client";
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { agentReplyAction, type AgentResult } from "@/lib/chat/agent-actions";
import { CHAT_IMAGE_MAX_BYTES, isChatImageType } from "@/lib/chat/shared";

/** 客服回复框：文字 + 图片，Enter 发送，Shift+Enter 换行 */
export function AgentReply({ conversationId }: { conversationId: string }) {
  const t = useTranslations("chatDesk");
  const te = useTranslations("contact");
  const formRef = useRef<HTMLFormElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, action, pending] = useActionState<AgentResult, FormData>(async (prev, fd) => {
    const r = await agentReplyAction(prev, fd);
    if (r.ok) {
      formRef.current?.reset();
      setFileName(null);
    }
    return r;
  }, { ok: false });

  const err = localError ?? (!state.ok && state.code ? (te.has(`errors.${state.code}`) ? te(`errors.${state.code}`) : t("sendFailed")) : null);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-2 border-t border-gray-100 bg-paper p-3">
      <input type="hidden" name="conversationId" value={conversationId} />
      {fileName && <p className="text-xs text-gray-700">{t("attached", { name: fileName })}</p>}
      {err && <p role="alert" className="text-xs text-[#b42318]">{err}</p>}
      <div className="flex items-end gap-2">
        <label className="inline-flex min-h-touch min-w-touch cursor-pointer items-center justify-center border border-gray-300 text-lg" title={t("attach")}>
          <span aria-hidden>＋</span>
          <span className="sr-only">{t("attach")}</span>
          <input type="file" name="image" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              setLocalError(null);
              if (!f) return setFileName(null);
              if (!isChatImageType(f.type)) {
                e.target.value = "";
                return setLocalError(te("errors.file_type_invalid"));
              }
              if (f.size > CHAT_IMAGE_MAX_BYTES) {
                e.target.value = "";
                return setLocalError(te("errors.file_too_large"));
              }
              setFileName(f.name);
            }} />
        </label>
        <textarea name="body" rows={2} maxLength={2000} placeholder={t("placeholder")} aria-label={t("placeholder")}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className="min-h-touch flex-1 resize-y rounded-field border border-gray-300 bg-paper px-3 py-2 text-sm" />
        <button type="submit" disabled={pending} className="min-h-touch bg-ink px-5 text-sm text-paper disabled:opacity-40">
          {pending ? t("sending") : t("send")}
        </button>
      </div>
    </form>
  );
}
