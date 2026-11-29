import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TranslationStore } from "./core";

/**
 * message_translations 存储（6.5、12.4）。该表含客户原文，RLS 只允许 cs_lead、admin 读取，
 * 写入只能在服务端用 service_role 完成（lib/supabase/admin.ts 的允许场景：翻译留痕与缓存）。
 */
export function createDbTranslationStore(): TranslationStore {
  const db = createAdminClient();
  return {
    async findCached(key) {
      const { data, error } = await db
        .from("message_translations")
        .select("translated")
        .eq("cache_key", key)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error("translate_cache_read_failed");
      return (data?.translated as string | undefined) ?? null;
    },
    async countBilledSince(since, provider) {
      const { count, error } = await db
        .from("message_translations")
        .select("id", { count: "exact", head: true })
        .eq("provider", provider)
        .gte("created_at", since.toISOString());
      if (error) throw new Error("translate_count_failed");
      return count ?? 0;
    },
    async save(row) {
      const { error } = await db.from("message_translations").insert({
        cache_key: row.cacheKey,
        source_lang: row.sourceLang,
        target_lang: row.targetLang,
        original: row.original,
        translated: row.translated,
        provider: row.provider,
        chatwoot_message_id: row.chatwootMessageId ?? null,
      });
      if (error) throw new Error("translate_cache_write_failed");
    },
  };
}

/** 开发环境没有 service_role 时的进程内存储（只用于本地调试，生产不会使用）。 */
export function createMemoryTranslationStore(): TranslationStore {
  const rows: { key: string; translated: string; provider: string; at: Date }[] = [];
  return {
    async findCached(key) {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i]!.key === key) return rows[i]!.translated;
      return null;
    },
    async countBilledSince(since, provider) {
      return rows.filter((r) => r.provider === provider && r.at >= since).length;
    },
    async save(row) {
      rows.push({ key: row.cacheKey, translated: row.translated, provider: row.provider, at: new Date() });
    },
  };
}
