"use client";
import { useActionState, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { agentReplyAction, type AgentResult } from "@/lib/chat/agent-actions";
import { CHAT_IMAGE_MAX_BYTES, isChatImageType } from "@/lib/chat/shared";
import { asTrLang, requestTranslation, TR_LANGS, type TrLang } from "@/lib/chat/translate-client";

/**
 * 客服回复框：文字 + 图片，Enter 发送，Shift+Enter 换行。
 * 翻译后发送（12.4）：先预览译文，客服确认“用译文”后才替换输入框，再由客服自己点发送。
 */
export function AgentReply({ conversationId, visitorLocale }: { conversationId: string; visitorLocale?: string | null }) {
  const t = useTranslations("chatDesk");
  const te = useTranslations("contact");
  const myLang = (asTrLang(useLocale()) ?? "zh") as TrLang;
  const [target, setTarget] = useState<TrLang>(asTrLang(visitorLocale) ?? "en");
  const [preview, setPreview] = useState<{ busy: boolean; text?: string; err?: boolean }>({ busy: false });
  const textRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, action, pending] = useActionState<AgentResult, FormData>(async (prev, fd) => {
    const r = await agentReplyAction(prev, fd);
    if (r.ok) {
      formRef.current?.reset();
      setFileName(null);
      setPreview({ busy: false });
    }
    return r;
  }, { ok: false });

  const err = localError ?? (!state.ok && state.code ? (te.has(`errors.${state.code}`) ? te(`errors.${state.code}`) : t("sendFailed")) : null);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-2 border-t border-gray-100 bg-paper p-3">
      <input type="hidden" name="conversationId" value={conversationId} />
      {fileName && <p className="text-xs text-gray-700">{t("attached", { name: fileName })}</p>}
      {err && <p role="alert" className="text-xs text-[#b42318]">{err}</p>}
      {preview.text !== undefined && (
        <div className="flex flex-col gap-2 border border-accent-soft bg-sand p-2 text-sm">
          <span className="text-[11px] text-gray-500">{t("translationPreview", { lang: t(`langs.${target}`) })}</span>
          <p className="whitespace-pre-wrap break-words">{preview.text}</p>
          <div className="flex gap-3 text-xs">
            <button type="button" className="min-h-[36px] border border-ink px-3"
              onClick={() => { if (textRef.current) textRef.current.value = preview.text ?? ""; setPreview({ busy: false }); textRef.current?.focus(); }}>
              {t("useTranslation")}
            </button>
            <button type="button" className="min-h-[36px] px-3 text-gray-500" onClick={() => setPreview({ busy: false })}>{t("discardTranslation")}</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
        <label className="flex items-center gap-1">
          {t("translateTo")}
          <select value={target} onChange={(e) => setTarget(e.target.value as TrLang)} className="min-h-[32px] border border-gray-300 bg-paper px-1">
            {TR_LANGS.map((l) => <option key={l} value={l}>{t(`langs.${l}`)}</option>)}
          </select>
        </label>
        <button type="button" disabled={preview.busy || target === myLang} className="min-h-[32px] border border-gray-300 px-2 disabled:opacity-40"
          onClick={async () => {
            const text = textRef.current?.value.trim();
            if (!text) return;
            setPreview({ busy: true });
            const r = await requestTranslation(text, myLang, target);
            setPreview(r.ok ? { busy: false, text: r.text } : { busy: false, err: true });
          }}>
          {preview.busy ? t("translating") : t("previewTranslation")}
        </button>
        {preview.err && <span className="text-[#b42318]">{t("translateFailed")}</span>}
      </div>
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
        <textarea ref={textRef} name="body" rows={2} maxLength={2000} placeholder={t("placeholder")} aria-label={t("placeholder")}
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
