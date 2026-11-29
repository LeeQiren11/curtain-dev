import type { Locale } from "./config";

/** 数据库多语言 jsonb 的值，如 {"zh":"遮光布","en":"Blackout"} */
export type I18nText = Partial<Record<Locale, string>> | null | undefined;

/**
 * 把数据库视图返回的 jsonb（生成为 Json 类型）安全转为 I18nText。
 * 视图字段无法被 Supabase 推断为具体结构，这里做运行时窄化：非对象则返回 null。
 */
export function asI18n(v: unknown): I18nText {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof val === "string") out[k] = val;
    }
    return out;
  }
  return null;
}

/**
 * 业务内容取值（7.3）：当前语言 → en → zh。
 * translation_status 中标记为 needs_review 的语言视为“未校对”，
 * 未开启 allow_machine_translation 时跳过该语言（7.4）。
 */
export function pick(
  obj: I18nText,
  locale: Locale,
  opts: { unreviewed?: readonly string[]; allowMachine?: boolean } = {},
): string {
  if (!obj) return "";
  const skip = (l: string) => !opts.allowMachine && (opts.unreviewed ?? []).includes(l);
  for (const l of [locale, "en", "zh"] as const) {
    const v = obj[l];
    if (v && !skip(l)) return v;
  }
  return "";
}

/** 从 products.translation_status（如 {vi:'needs_review'}）取出未校对语言列表 */
export function unreviewedLocales(status: Record<string, string> | null | undefined): string[] {
  return Object.entries(status ?? {})
    .filter(([, s]) => s === "needs_review")
    .map(([l]) => l);
}
