"use client";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { LOCALES, type Locale } from "@/lib/i18n/config";
import { usePathname, useRouter } from "@/lib/i18n/navigation";

/** 语言名称用各自语言书写，不走 i18n（这是惯例，便于用户找到自己的语言） */
const NATIVE: Record<Locale, string> = { en: "English", zh: "中文", vi: "Tiếng Việt", id: "Bahasa Indonesia" };

/**
 * 语言切换（7.2）。切换后 next-intl 写 Cookie。
 * TODO(T06): 已登录时同步写回 profiles.locale（经 Server Action）。
 */
export function LanguageSwitcher() {
  const t = useTranslations("nav");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only">{t("language")}</span>
      <select
        value={locale}
        disabled={pending}
        onChange={(e) => start(() => router.replace(pathname, { locale: e.target.value as Locale }))}
        className="min-h-touch border-0 bg-transparent text-sm text-ink"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {NATIVE[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
