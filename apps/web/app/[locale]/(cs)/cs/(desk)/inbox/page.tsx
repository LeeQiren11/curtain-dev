import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { PageHeader } from "@/components/site/PageHero";
import { ChatRealtime } from "@/components/chat/ChatRealtime";
import { AgentReply } from "@/components/chat/AgentReply";
import { MessageTranslate } from "@/components/chat/MessageTranslate";
import { CustomerPanel } from "@/components/cs/CustomerPanel";
import { asTrLang } from "@/lib/chat/translate-client";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import { agentUpdateAction } from "@/lib/chat/agent-actions";
import { chatAdmin, withSignedImages } from "@/lib/chat/server";

type Conv = {
  id: string;
  visitor_name: string | null;
  visitor_contact: string | null;
  country_code: string | null;
  locale: string | null;
  page_url: string | null;
  assigned_to: string | null;
  status: string;
  last_message_at: string;
  last_visitor_message_at: string | null;
  agent_read_at: string | null;
  bot_active: boolean;
  created_at: string;
};

const COLS = "id, visitor_name, visitor_contact, country_code, locale, page_url, assigned_to, status, last_message_at, last_visitor_message_at, agent_read_at, bot_active, created_at";

function unread(c: Conv) {
  return !!c.last_visitor_message_at && (!c.agent_read_at || c.last_visitor_message_at > c.agent_read_at);
}

/**
 * 客服在线对话台：左边会话列表（本人负责国家 + 分配给本人；主管与管理员看全部），右边对话与回复。
 * 新消息经 Supabase Realtime 实时刷新；访客发图片、客服回图片都走私有桶签名链接。
 */
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ c?: string; tab?: string }>;
}) {
  const { locale } = await params;
  const { c: selectedId, tab = "open" } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("chatDesk");
  const tb = await getTranslations("backoffice");
  const tc = await getTranslations("contact");
  const session = await getSession();
  const db = await createClient();

  const { data } = await db
    .from("chat_conversations")
    .select(COLS)
    .eq("status", tab === "closed" ? "closed" : "open")
    .order("last_message_at", { ascending: false })
    .limit(100);
  const list = (data ?? []) as Conv[];

  let selected: Conv | null = list.find((c) => c.id === selectedId) ?? null;
  if (selectedId && !selected) {
    const { data: one } = await db.from("chat_conversations").select(COLS).eq("id", selectedId).maybeSingle();
    selected = (one as Conv | null) ?? null;
  }

  let messages: Awaited<ReturnType<typeof withSignedImages>> = [];
  if (selected) {
    const { data: rows } = await db
      .from("chat_messages")
      .select("id, sender, body, image_path, created_at")
      .eq("conversation_id", selected.id)
      .order("id")
      .limit(500);
    const admin = chatAdmin();
    messages = admin
      ? await withSignedImages(admin, rows ?? [])
      : (rows ?? []).map((r) => ({ id: r.id, sender: r.sender as "visitor", body: r.body, image: null, created_at: r.created_at }));
    if (unread(selected)) await callRpc(db, "fn_chat_agent_update", { p_conversation_id: selected.id, p_action: "read" });
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(locale, { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const who = (c: Conv) => c.visitor_name || t("anonymous");
  const owner = (c: Conv) =>
    !c.assigned_to ? t("unassigned") : c.assigned_to === session?.userId ? t("assignedToMe") : t("assignedToOther");

  return (
    <div className="flex flex-col gap-4">
      <ChatRealtime conversationId={selected?.id} />
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("title") }]} title={t("title")} meta={t("intro")} />

      <div className="grid min-h-[70dvh] border border-gray-100 bg-paper desktop:grid-cols-[320px_1fr]">
        <aside className={`flex flex-col border-gray-100 desktop:border-r ${selected ? "hidden desktop:flex" : "flex"}`}>
          <div className="flex border-b border-gray-100 text-sm">
            {(["open", "closed"] as const).map((k) => (
              <Link key={k} href={`/cs/inbox?tab=${k}`}
                className={`flex min-h-touch flex-1 items-center justify-center ${tab === k ? "border-b-2 border-ink font-medium" : "text-gray-500"}`}>
                {t(`tabs.${k}`)}
              </Link>
            ))}
          </div>
          {list.length === 0 ? (
            <p className="p-6 text-sm text-gray-500">{t("empty")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-gray-100 overflow-y-auto">
              {list.map((c) => (
                <li key={c.id}>
                  <Link href={`/cs/inbox?tab=${tab}&c=${c.id}`}
                    className={`flex flex-col gap-1 px-4 py-3 hover:bg-sand ${selected?.id === c.id ? "bg-sand" : ""}`}>
                    <span className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        {unread(c) && <span aria-label={t("unread")} className="h-2 w-2 shrink-0 rounded-full bg-[#d92d20]" />}
                        <span className={`truncate ${unread(c) ? "font-semibold" : ""}`}>{who(c)}</span>
                      </span>
                      <span className="shrink-0 text-xs text-gray-500">{fmt(c.last_message_at)}</span>
                    </span>
                    <span className="text-xs text-gray-500">
                      {c.country_code ? tc(`countries.${c.country_code}`) : t("unknownCountry")} · {owner(c)}
                      {c.bot_active && <> · {t("botActive")}</>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className={`min-h-0 flex-col ${selected ? "flex" : "hidden desktop:flex"}`}>
          {!selected ? (
            <p className="m-auto p-6 text-sm text-gray-500">{t("pick")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-100 px-4 py-3 text-sm">
                <Link href={`/cs/inbox?tab=${tab}`} className="inline-flex min-h-touch items-center gap-1 desktop:hidden">← {t("backToList")}</Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{who(selected)}</span>
                  <span className="text-xs text-gray-500">
                    {[selected.visitor_contact, selected.country_code ? tc(`countries.${selected.country_code}`) : null, selected.locale?.toUpperCase(), owner(selected)]
                      .filter(Boolean).join(" · ")}
                  </span>
                  {selected.page_url && <span className="truncate text-xs text-gray-500">{t("fromPage")}: {selected.page_url}</span>}
                </div>
                <div className="flex gap-2">
                  {selected.assigned_to !== session?.userId && (
                    <form action={agentUpdateAction}>
                      <input type="hidden" name="conversationId" value={selected.id} />
                      <input type="hidden" name="action" value="claim" />
                      <button type="submit" className="min-h-[40px] border border-gray-300 px-3 text-xs">{t("claim")}</button>
                    </form>
                  )}
                  <form action={agentUpdateAction}>
                    <input type="hidden" name="conversationId" value={selected.id} />
                    <input type="hidden" name="action" value={selected.status === "open" ? "close" : "reopen"} />
                    <button type="submit" className="min-h-[40px] border border-ink px-3 text-xs">
                      {selected.status === "open" ? t("close") : t("reopen")}
                    </button>
                  </form>
                </div>
              </div>

              <div className="flex max-h-[60dvh] min-h-[320px] flex-1 flex-col-reverse gap-3 overflow-y-auto bg-gray-50 px-4 py-4">
                {[...messages].reverse().map((m) => {
                  const mine = m.sender === "agent";
                  const bot = m.sender === "bot";
                  return (
                    <div key={m.id} className={`flex max-w-[80%] flex-col gap-1 ${mine || bot ? "items-end self-end" : "items-start self-start"}`}>
                      <div className={`flex flex-col gap-2 px-3 py-2 text-sm ${mine ? "bg-ink text-paper" : bot ? "border border-accent-soft bg-sand" : "border border-gray-100 bg-paper"}`}>
                        {m.image && (
                          <a href={m.image} target="_blank" rel="noopener noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element -- 对话图片为私有桶签名链接 */}
                            <img src={m.image} alt={tc("imageAlt")} className="max-h-64 max-w-full object-contain" />
                          </a>
                        )}
                        {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                        {m.body && m.sender === "visitor" && <MessageTranslate text={m.body} from={asTrLang(selected.locale) ?? "auto"} to={asTrLang(locale) ?? "zh"} />}
                      </div>
                      <span className="text-[11px] text-gray-500">{mine ? t("agent") : bot ? t("bot") : who(selected)} · {fmt(m.created_at)}</span>
                    </div>
                  );
                })}
              </div>
              <AgentReply conversationId={selected.id} visitorLocale={selected.locale} />
              <CustomerPanel conversationId={selected.id} locale={locale} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
