import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES } from "./config";

/**
 * 所有页面以 /{locale}/ 开头（7.2）。
 * next-intl 负责：Cookie → Accept-Language → 默认语言 的判定，以及 hreflang 的 Link 响应头。
 * “用户已保存偏好 profiles.locale”在登录成功后写回 Cookie 实现（T04/T06）。
 * “所选国家默认语言”在国家选择弹窗中写 Cookie 实现（T06）。
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  localeCookie: { name: LOCALE_COOKIE, maxAge: 60 * 60 * 24 * 365 },
});
