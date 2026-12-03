"use client";
import { useEffect } from "react";
import { useRouter } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * 客服后台的实时刷新：订阅 Supabase Realtime 的新消息（RLS 决定每个客服能收到哪些），
 * 收到后刷新当前页面（服务端重新读取消息并生成图片签名链接）。
 * 另有 15 秒兜底刷新，网络或 Realtime 连接异常时也不会漏消息。
 */
export function ChatRealtime({ conversationId }: { conversationId?: string }) {
  const router = useRouter();
  useEffect(() => {
    const db = createClient();
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => router.refresh(), 150);
    };
    const channel = db
      .channel(`chat-${conversationId ?? "all"}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          ...(conversationId ? { filter: `conversation_id=eq.${conversationId}` } : {}),
        },
        refresh,
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_conversations" }, refresh)
      .subscribe();
    const fallback = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(fallback);
      void db.removeChannel(channel);
    };
  }, [conversationId, router]);
  return null;
}
