"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { pick, type I18nText } from "@/lib/i18n/pick";
import { setProfileCountry } from "@/lib/auth/preferences";
import { usePathname, useRouter } from "@/lib/i18n/navigation";
import { COUNTRY_COOKIE, type Locale } from "@/lib/i18n/config";
import { recommendLocale } from "@/lib/i18n/recommend";

type Country = {
  code: string;
  name: I18nText;
  default_locale: string;
  locales_allowed: string[];
};

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  const value = m?.[1];
  return value ? decodeURIComponent(value) : null;
}

function writeCookie(name: string, value: string, days = 365): void {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${days * 24 * 3600}; samesite=lax`;
}

/**
 * 首次访问的国家选择弹窗（7.2）。
 * - 无 COUNTRY Cookie 时弹出，列出数据库 countries 表中 enabled=true 的国家（按 sort）。
 * - 选择后写 COUNTRY Cookie，并按该国 default_locale 推荐语言（不在 locales_allowed 时回退 default_locale）。
 * - 已登录时经 Server Action 写回 profiles.country_code。
 */
export function CountrySelect() {
  const t = useTranslations("country");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();

  const [countries, setCountries] = useState<Country[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // 已有国家 Cookie 则不弹；否则加载 enabled 国家列表
    if (readCookie(COUNTRY_COOKIE)) return;
    let alive = true;
    (async () => {
      try {
        const db = createClient();
        const { data } = await db
          .from("countries")
          .select("code, name, default_locale, locales_allowed")
          .eq("enabled", true)
          .order("sort", { ascending: true });
        if (!alive) return;
        const list = (data ?? []) as Country[];
        setCountries(list);
        if (list.length > 0) setOpen(true);
      } catch {
        /* 查询失败则不弹窗，不阻塞浏览 */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function choose(code: string) {
    setLoading(true);
    writeCookie(COUNTRY_COOKIE, code);
    const c = countries.find((x) => x.code === code);
    const next = recommendLocale({
      current: locale,
      defaultLocale: c?.default_locale ?? "en",
      allowed: c?.locales_allowed ?? [],
    });
    await setProfileCountry(code);
    setOpen(false);
    if (next !== locale) {
      router.replace(pathname, { locale: next });
    }
    setLoading(false);
  }

  return (
    <Modal open={open} onClose={() => setOpen(false)} title={t("selectTitle")} closeLabel={tc("close")}>
      <div className="flex flex-col gap-2">
        {countries.map((c) => (
          <Button key={c.code} variant="outline" disabled={loading} onClick={() => choose(c.code)}>
            {pick(c.name, locale)}
          </Button>
        ))}
      </div>
    </Modal>
  );
}
