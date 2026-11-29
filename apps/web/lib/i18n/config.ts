/**
 * 语言与国家的“代码层常量”。
 * 注意：国家开关、默认语言、币种以数据库 countries / locales 表为准（7.1：开新国家只改数据）。
 * 这里的 LOCALES 只是路由白名单——新增语言时需要同时加 messages/xx.json（7.6）。
 */
export const LOCALES = ["en", "zh", "vi", "id"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_COOKIE = "NEXT_LOCALE";
export const COUNTRY_COOKIE = "COUNTRY";

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}
