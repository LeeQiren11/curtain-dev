"use client";
/** 客服台调用 /api/translate（只返回译文，不发送） */
export type TrLang = "zh" | "en" | "vi" | "id";
export const TR_LANGS: readonly TrLang[] = ["zh", "en", "vi", "id"];
export const asTrLang = (s: string | null | undefined): TrLang | null => (TR_LANGS as readonly string[]).includes(s ?? "") ? (s as TrLang) : null;

export async function requestTranslation(text: string, from: TrLang | "auto", to: TrLang): Promise<{ ok: boolean; text: string; code?: string }> {
  try {
    const res = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, from, to }) });
    if (!res.ok) return { ok: false, text, code: res.status === 429 ? "rate_limited" : "translate_failed" };
    const j = (await res.json()) as { ok: boolean; text: string; code?: string };
    return j;
  } catch {
    return { ok: false, text, code: "translate_failed" };
  }
}
