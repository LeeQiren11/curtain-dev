import type { Metadata } from "next";
import { DEFAULT_LOCALE, LOCALES } from "@/lib/i18n/config";

/**
 * 站内路径的 canonical 与 hreflang（手册 7.2、A7）。
 *
 * @param locale 当前页面语言
 * @param path   不带语言前缀的站内路径，例如 ""、"/factories"、`/products/${id}`
 *
 * x-default 指向默认语言 en，与 7.2 的“缺失回退英文”一致。
 * 返回值交给页面自己的 generateMetadata，避免在 layout 层给所有子页写同一个 canonical。
 */
export function localeAlternates(locale: string, path = ""): Metadata["alternates"] {
  const suffix = path === "/" ? "" : path;
  return {
    canonical: `/${locale}${suffix}`,
    languages: {
      ...Object.fromEntries(LOCALES.map((l) => [l, `/${l}${suffix}`])),
      "x-default": `/${DEFAULT_LOCALE}${suffix}`,
    },
  };
}

/** 站点基址。与 layout 的 metadataBase 使用同一变量，缺省回退本地。 */
export function siteBaseUrl(): string {
  return process.env.APP_BASE_URL ?? "http://localhost:3000";
}
