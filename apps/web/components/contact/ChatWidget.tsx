"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CHAT_IMAGE_MAX_BYTES, isChatImageType, type ChatMessage, type ChatState } from "@/lib/chat/shared";
import { formatChinaTime, weekdaysLabel, type HoursStatus } from "@/lib/chat/hours";

const STARTED_KEY = "veluno_chat_started";
const SEEN_KEY = "veluno_chat_seen";
const POLL_MS = 3000;

function safeSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* 隐私模式下忽略 */
  }
}

export function chatStarted(): boolean {
  try {
    return localStorage.getItem(STARTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function lastSeenId(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? "0") || 0;
  } catch {
    return 0;
  }
}

function merge(prev: ChatMessage[], next: ChatMessage[]): ChatMessage[] {
  if (next.length === 0) return prev;
  const seen = new Set(prev.map((m) => m.id));
  return [...prev, ...next.filter((m) => !seen.has(m.id))].sort((a, b) => a.id - b.id);
}

/**
 * 站内网页对话（访客侧）。不需要登录；第一次发送时创建会话并按国家分配客服。
 * 面板打开期间每 3 秒向 /api/chat 拉取新消息；客服在后台实时看到并回复。
 */
export function ChatWidget({ country, countryLabel }: { country: string | null; countryLabel: string | null }) {
  const t = useTranslations("contact");
  const th = useTranslations("hours");
  const [hours, setHours] = useState<HoursStatus | null>(null);
  const locale = useLocale();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasConversation, setHasConversation] = useState(false);
  const [closed, setClosed] = useState(false);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastId = useRef(0);

  const apply = useCallback((s: ChatState) => {
    if (s.conversationId) {
      setHasConversation(true);
      safeSet(STARTED_KEY, "1");
    }
    setClosed(s.status === "closed");
    if (s.hours) setHours(s.hours);
    if (s.messages.length > 0) {
      setMessages((prev) => {
        const out = merge(prev, s.messages);
        lastId.current = out.at(-1)?.id ?? lastId.current;
        safeSet(SEEN_KEY, String(lastId.current));
        return out;
      });
    }
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/chat?after=${lastId.current}`, { cache: "no-store" });
      if (!res.ok) return;
      apply((await res.json()) as ChatState);
    } catch {
      /* 网络抖动时下次再拉 */
    }
  }, [apply]);

  useEffect(() => {
    void poll();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [poll]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const pickFile = (f: File | null) => {
    setError(null);
    if (!f) return setFile(null);
    if (!isChatImageType(f.type)) return setError(t("errors.file_type_invalid"));
    if (f.size > CHAT_IMAGE_MAX_BYTES) return setError(t("errors.file_too_large"));
    setFile(f);
  };

  const send = (e: FormEvent) => {
    e.preventDefault();
    void deliver(text.trim(), file);
  };

  const deliver = async (bodyText: string, withFile: File | null) => {
    if (sending || (!bodyText && !withFile)) return;
    setSending(true);
    setError(null);
    const fd = new FormData();
    fd.set("body", bodyText);
    if (withFile) fd.set("image", withFile);
    fd.set("after", String(lastId.current));
    fd.set("locale", locale);
    fd.set("page", window.location.pathname);
    if (country) fd.set("country", country);
    if (!hasConversation) {
      fd.set("name", name);
      fd.set("contact", contact);
    }
    try {
      const res = await fetch("/api/chat", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as ChatState & { error?: string };
      if (!res.ok) {
        const code = data.error ?? "send_failed";
        setError(t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.send_failed"));
      } else {
        apply(data);
        if (bodyText === text.trim() && withFile === file) {
          setText("");
          setFile(null);
          if (fileRef.current) fileRef.current.value = "";
        }
      }
    } catch {
      setError(t("errors.send_failed"));
    } finally {
      setSending(false);
    }
  };

  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {hours && (
        <div className="flex flex-col gap-0.5 border-b border-gray-100 bg-paper px-4 py-2 text-xs" role="status">
          <span className="flex items-center gap-2 font-medium text-ink">
            <span aria-hidden className={`h-2 w-2 rounded-full ${hours.online ? "bg-[#12b76a]" : "bg-gray-300"}`} />
            {hours.online ? th("online") : hours.nextOpen ? th("offline", { next: formatChinaTime(hours.nextOpen, locale) }) : th("offlineNoNext")}
          </span>
          <span className="text-gray-500">
            {th("title")}: {th("line", { days: weekdaysLabel(hours.weekdays, locale, th("daysSep")), open: hours.open, close: hours.close })} · {th("closed")}
          </span>
        </div>
      )}
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-gray-50 px-4 py-4" aria-live="polite">
        <div className="max-w-[85%] self-start border border-gray-100 bg-paper px-3 py-2 text-sm">
          {countryLabel ? t("greetingCountry", { country: countryLabel }) : t("greeting")}
          <p className="mt-1 text-xs text-gray-500">{t("offlineHint")}</p>
        </div>
        {messages.map((m) => {
          const mine = m.sender === "visitor";
          const bot = m.sender === "bot";
          return (
            <div key={m.id} className={`flex max-w-[85%] flex-col gap-1 ${mine ? "items-end self-end" : "items-start self-start"}`}>
              <div className={`flex flex-col gap-2 px-3 py-2 text-sm ${mine ? "bg-ink text-paper" : bot ? "border border-accent-soft bg-sand text-ink" : "border border-gray-100 bg-paper text-ink"}`}>
                {m.image && (
                  <a href={m.image} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 对话图片为私有桶签名链接 */}
                    <img src={m.image} alt={t("imageAlt")} className="max-h-56 max-w-full object-contain" />
                  </a>
                )}
                {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
              </div>
              <span className="text-[11px] text-gray-500">{mine ? t("you") : bot ? t("bot") : t("agent")} · {time(m.created_at)}</span>
            </div>
          );
        })}
        {closed && <p className="text-center text-xs text-gray-500">{t("closedNote")}</p>}
      </div>

      <form onSubmit={send} className="flex flex-col gap-2 border-t border-gray-100 bg-paper p-3">
        {!hasConversation && (
          <div className="grid grid-cols-2 gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("name")}
              aria-label={t("name")} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
            <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} placeholder={t("contactField")}
              aria-label={t("contactField")} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
          </div>
        )}
        {preview && (
          <div className="flex items-center gap-2 text-xs text-gray-700">
            {/* eslint-disable-next-line @next/next/no-img-element -- 本地预览 */}
            <img src={preview} alt="" className="h-12 w-12 object-cover" />
            <button type="button" onClick={() => pickFile(null)} className="min-h-[32px] underline">{t("removeImage")}</button>
          </div>
        )}
        {error && <p role="alert" className="text-xs text-[#b42318]">{error}</p>}
        <button type="button" disabled={sending} onClick={() => void deliver(t("handoffText"), null)}
          className="self-start text-xs text-accent-deep underline-offset-4 hover:underline disabled:opacity-40">
          {t("handoffButton")}
        </button>
        <div className="flex items-end gap-2">
          <label className="inline-flex min-h-touch min-w-touch cursor-pointer items-center justify-center border border-gray-300 text-lg" title={t("attach")}>
            <span aria-hidden>＋</span>
            <span className="sr-only">{t("attach")}</span>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
          </label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000}
            placeholder={t("placeholder")} aria-label={t("placeholder")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            className="min-h-touch flex-1 resize-none rounded-field border border-gray-300 bg-paper px-3 py-2 text-sm" />
          <button type="submit" disabled={sending || (!text.trim() && !file)}
            className="min-h-touch bg-ink px-4 text-sm text-paper disabled:opacity-40">
            {sending ? t("sending") : t("send")}
          </button>
        </div>
      </form>
    </div>
  );
}
