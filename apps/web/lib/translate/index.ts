import "server-only";
import { serverEnv } from "@/lib/env.server";
import { deepseekTranslator } from "./deepseek";
import { translateWithBudget, type SafeTranslateResult, type TranslateInput, type TranslationStore } from "./core";
import { createDbTranslationStore, createMemoryTranslationStore } from "./store";
import type { Translator } from "./types";

export type { Lang, Translator } from "./types";
export { cacheKey } from "./core";
export type { SafeTranslateResult } from "./core";

/** 按 TRANSLATE_PROVIDER 选择实现。新增供应商：写 lib/translate/xxx.ts 并在此登记。 */
export function getTranslator(): Translator {
  switch (serverEnv().TRANSLATE_PROVIDER) {
    case "deepseek":
    default:
      return deepseekTranslator;
  }
}

let devStore: TranslationStore | null = null;

/**
 * 生产：message_translations（必须可用，否则拒绝翻译，避免绕过每日上限）；
 * 开发：未配置 service_role 时退回进程内存储。
 */
function getStore(): TranslationStore | null {
  try {
    return createDbTranslationStore();
  } catch {
    if (process.env.NODE_ENV === "production") return null;
    devStore ??= createMemoryTranslationStore();
    return devStore;
  }
}

/**
 * 业务代码只调用这个函数（12.4）：
 *   相同文本按 hash(text, from, to) 命中缓存，不重复计费；
 *   超过 TRANSLATE_DAILY_LIMIT（当日实际调用次数）返回 translate_daily_limit，回退原文；
 *   订单号、金额等用占位符保护，丢失时回退原文；失败不阻塞会话。
 * TRANSLATE_DAILY_LIMIT 未设置时不限次数——生产环境启用翻译必须设置（env.rules.ts，Q8 数值待确认）。
 */
export async function safeTranslate(input: TranslateInput): Promise<SafeTranslateResult> {
  const env = serverEnv();
  return translateWithBudget(input, {
    translator: getTranslator(),
    provider: env.TRANSLATE_PROVIDER,
    store: getStore(),
    dailyLimit: env.TRANSLATE_DAILY_LIMIT,
  });
}
