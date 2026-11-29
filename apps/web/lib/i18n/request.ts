import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE } from "./config";
import { routing } from "./routing";
import { mergeWithFallback, type Messages } from "./merge";

/**
 * 界面文案加载（7.3）：当前语言缺失的键自动回退英文；开发环境在控制台警告。
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : DEFAULT_LOCALE;

  const en = (await import("../../messages/en.json")).default as Messages;
  const current =
    locale === "en" ? en : ((await import(`../../messages/${locale}.json`)).default as Messages);

  return {
    locale,
    messages: mergeWithFallback(en, current, locale),
    onError(error) {
      if (process.env.NODE_ENV !== "production") console.warn(`[i18n] ${error.message}`);
    },
    getMessageFallback({ namespace, key }) {
      return [namespace, key].filter(Boolean).join(".");
    },
  };
});
