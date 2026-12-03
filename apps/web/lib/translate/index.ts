import "server-only";
import { serverEnv } from "@/lib/env.server";
import { deepseekTranslator } from "./deepseek";
import { workersAiTranslator } from "./workers-ai";
import { translateWithBudget, type SafeTranslateResult, type TranslateInput, type TranslationStore } from "./core";
import { createDbTranslationStore, createMemoryTranslationStore } from "./store";
import type { Translator } from "./types";

export type { Lang, Translator } from "./types";
export { cacheKey } from "./core";
export type { SafeTranslateResult } from "./core";

/** 实际使用的供应商：显式 TRANSLATE_PROVIDER 优先；否则有 DEEPSEEK_API_KEY 用 DeepSeek，没有则用 Workers AI（免费额度）。 */
export function translateProvider(): "deepseek" | "workers-ai" {
  const env = serverEnv();
  return env.TRANSLATE_PROVIDER ?? (env.DEEPSEEK_API_KEY ? "deepseek" : "workers-ai");
}

/** 新增供应商：写 lib/translate/xxx.ts 并在此登记。 */
export function getTranslator(): Translator {
  return translateProvider() === "deepseek" ? deepseekTranslator : workersAiTranslator;
}

/** Workers AI 未设上限时默认每天 300 次实际调用（缓存命中不计），远低于免费额度 */
const WORKERS_AI_DEFAULT_LIMIT = 300;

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
    provider: translateProvider(),
    store: getStore(),
    dailyLimit: env.TRANSLATE_DAILY_LIMIT ?? (translateProvider() === "workers-ai" ? WORKERS_AI_DEFAULT_LIMIT : undefined),
  });
}
