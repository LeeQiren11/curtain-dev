import { createHash } from "node:crypto";
import { protect, restore } from "./protect";
import type { Lang, Translator } from "./types";

/**
 * 翻译核心流程（12.4）：缓存 → 每日上限 → 占位符保护 → 调用供应商 → 还原 → 写缓存。
 * 不依赖 Supabase 与环境变量，便于单元测试；lib/translate/index.ts 负责组装依赖。
 */

/** 缓存键 hash(text, from, to)（12.4），对应 message_translations.cache_key */
export function cacheKey(text: string, from: string, to: string): string {
  return createHash("sha256").update(`${from}\u0000${to}\u0000${text}`).digest("hex");
}

/** 当日起点（UTC 0 点）。每日上限按 UTC 自然日计算。 */
export function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** 翻译留痕与缓存的存取接口；生产实现为 message_translations 表。 */
export interface TranslationStore {
  findCached(key: string): Promise<string | null>;
  /** 当日已实际调用供应商（计费）的次数；缓存命中不计入 */
  countBilledSince(since: Date, provider: string): Promise<number>;
  save(row: {
    cacheKey: string;
    sourceLang: string;
    targetLang: string;
    original: string;
    translated: string;
    provider: string;
    chatwootMessageId?: number | null;
  }): Promise<void>;
}

export type SafeTranslateResult =
  | { ok: true; text: string; machine: true; cached: boolean; detectedFrom?: string }
  | { ok: false; text: string; code: string }; // 失败时返回原文，不阻塞会话（12.4）

export type TranslateInput = {
  text: string;
  from: "auto" | Lang;
  to: Lang;
  glossary?: Record<string, string>;
  chatwootMessageId?: number | null;
};

export async function translateWithBudget(
  input: TranslateInput,
  deps: {
    translator: Translator;
    provider: string;
    store: TranslationStore | null;
    dailyLimit?: number;
    now?: () => Date;
  },
): Promise<SafeTranslateResult> {
  const { translator, provider, store, dailyLimit } = deps;
  const key = cacheKey(input.text, input.from, input.to);

  if (store) {
    try {
      const hit = await store.findCached(key);
      if (hit !== null) return { ok: true, text: hit, machine: true, cached: true };
    } catch {
      // 缓存不可用不阻塞翻译，但下方的每日上限仍然要求能计数
    }
  }

  if (dailyLimit !== undefined) {
    if (!store) return { ok: false, text: input.text, code: "translate_store_unavailable" };
    let used: number;
    try {
      used = await store.countBilledSince(utcDayStart((deps.now ?? (() => new Date()))()), provider);
    } catch {
      // 无法计数时宁可不翻译，避免超出费用上限（Q8）
      return { ok: false, text: input.text, code: "translate_store_unavailable" };
    }
    if (used >= dailyLimit) return { ok: false, text: input.text, code: "translate_daily_limit" };
  }

  const { masked, tokens } = protect(input.text);
  try {
    const r = await translator.translate({ text: masked, from: input.from, to: input.to, glossary: input.glossary });
    const restored = restore(r.text, tokens);
    if (restored === null) return { ok: false, text: input.text, code: "translate_placeholder_lost" };
    if (store) {
      await store
        .save({
          cacheKey: key,
          sourceLang: r.detectedFrom ?? input.from,
          targetLang: input.to,
          original: input.text,
          translated: restored,
          provider,
          chatwootMessageId: input.chatwootMessageId ?? null,
        })
        .catch(() => undefined); // 留痕失败不影响本次结果
    }
    return { ok: true, text: restored, machine: true, cached: false, detectedFrom: r.detectedFrom };
  } catch (e) {
    const code = e instanceof Error ? (e.message.split(":")[0] ?? "translate_failed") : "translate_failed";
    return { ok: false, text: input.text, code };
  }
}
