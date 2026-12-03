/** 客服台翻译语言（服务端和客户端都能用，不能放进 "use client" 文件，否则服务端调用会报错） */
export type TrLang = "zh" | "en" | "vi" | "id";
export const TR_LANGS: readonly TrLang[] = ["zh", "en", "vi", "id"];
export const asTrLang = (s: string | null | undefined): TrLang | null => (TR_LANGS as readonly string[]).includes(s ?? "") ? (s as TrLang) : null;
