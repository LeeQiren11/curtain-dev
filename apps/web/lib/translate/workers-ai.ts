import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Translator } from "./types";

/**
 * Cloudflare Workers AI 翻译（免费额度内，无需另配密钥）。未配置 DEEPSEEK_API_KEY 时默认使用。
 * 先试 m2m100（专用翻译模型），失败再用通用指令模型；都不可用时抛错，由 safeTranslate 回退原文。
 */
type AiBinding = { run: (model: string, input: unknown) => Promise<unknown> };

const M2M = "@cf/meta/m2m100-1.2b";
const LLM = "@cf/meta/llama-3.1-8b-instruct-fast";
const M2M_LANG = { en: "english", zh: "chinese", vi: "vietnamese", id: "indonesian" } as const;
const LANG_NAME = { en: "English", zh: "Simplified Chinese", vi: "Vietnamese", id: "Indonesian" } as const;

async function getAi(): Promise<AiBinding> {
  const { env } = await getCloudflareContext({ async: true });
  const ai = (env as unknown as { AI?: AiBinding }).AI;
  if (!ai || typeof ai.run !== "function") throw new Error("translate_provider_error: no_ai_binding");
  return ai;
}

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("translate_provider_error: timeout")), ms))]);
}

export const workersAiTranslator: Translator = {
  async translate({ text, from, to, glossary }) {
    const ai = await getAi();
    // 有术语表或占位符时用指令模型（m2m100 不保证保留占位符）
    const needsLlm = (glossary && Object.keys(glossary).length > 0) || /⟦\d+⟧/.test(text) || from === "auto";
    if (!needsLlm) {
      try {
        const out = (await timeout(ai.run(M2M, { text, source_lang: M2M_LANG[from as keyof typeof M2M_LANG], target_lang: M2M_LANG[to] }), 12_000)) as { translated_text?: string };
        const s = out?.translated_text?.trim();
        if (s) return { text: s };
      } catch { /* 换指令模型 */ }
    }
    const terms = glossary && Object.keys(glossary).length
      ? `\nUse this glossary strictly:\n${Object.entries(glossary).map(([a, b]) => `${a} => ${b}`).join("\n")}`
      : "";
    const out = (await timeout(ai.run(LLM, {
      temperature: 0,
      max_tokens: 1200,
      messages: [
        {
          role: "system",
          content: `Translate the user's message${from === "auto" ? "" : ` from ${LANG_NAME[from]}`} to ${LANG_NAME[to]}. ` +
            "Output only the translation, no notes. Keep every token like ⟦0⟧ exactly as is, once each." + terms,
        },
        { role: "user", content: text },
      ],
    }), 15_000)) as { response?: string; choices?: { message?: { content?: string } }[] };
    const s = (out?.response ?? out?.choices?.[0]?.message?.content)?.trim();
    if (!s) throw new Error("translate_provider_error: empty");
    return { text: s };
  },
};
