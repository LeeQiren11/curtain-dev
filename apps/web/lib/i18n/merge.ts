export type Messages = { [key: string]: string | Messages };

/** 深度合并：以英文为底，用当前语言覆盖；缺失的键在开发环境输出警告（7.3）。 */
export function mergeWithFallback(base: Messages, current: Messages, locale: string, prefix = ""): Messages {
  const out: Messages = {};
  for (const [k, v] of Object.entries(base)) {
    const path = prefix ? `${prefix}.${k}` : k;
    const c = current[k];
    if (typeof v === "string") {
      if (typeof c === "string" && c !== "") out[k] = c;
      else {
        out[k] = v;
        if (process.env.NODE_ENV === "development") console.warn(`[i18n] missing "${path}" in ${locale}, fallback to en`);
      }
    } else {
      out[k] = mergeWithFallback(v, typeof c === "object" && c ? c : {}, locale, path);
    }
  }
  return out;
}
