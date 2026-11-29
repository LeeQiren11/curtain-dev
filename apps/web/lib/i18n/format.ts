import type { Locale } from "./config";

const INTL_LOCALE: Record<Locale, string> = { en: "en-US", zh: "zh-CN", vi: "vi-VN", id: "id-ID" };

/** VND、IDR 不显示小数（7.5）；其余币种 2 位。 */
const ZERO_DECIMAL = new Set(["VND", "IDR"]);

export function formatMoney(amount: number, currency: string, locale: Locale): string {
  const digits = ZERO_DECIMAL.has(currency) ? 0 : 2;
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

export function formatNumber(n: number, locale: Locale, maxFractionDigits = 2): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], { maximumFractionDigits: maxFractionDigits }).format(n);
}

export function formatDate(d: Date | string, locale: Locale, timeZone?: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: "medium", timeZone }).format(new Date(d));
}

export function formatDateTime(d: Date | string, locale: Locale, timeZone?: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: "medium", timeStyle: "short", timeZone }).format(
    new Date(d),
  );
}
