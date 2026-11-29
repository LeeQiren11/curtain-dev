import { isLocale, type Locale } from "./config";

/**
 * 选择国家后推荐语言（7.2）。
 * 规则：当前语言若在该国 locales_allowed 内则保持不变；
 * 否则用该国 default_locale；default_locale 非法时回退 en。
 */
export function recommendLocale(opts: {
  current: Locale;
  defaultLocale: string;
  allowed: readonly string[];
}): Locale {
  if (opts.allowed.includes(opts.current)) return opts.current;
  if (isLocale(opts.defaultLocale)) return opts.defaultLocale;
  return "en";
}
