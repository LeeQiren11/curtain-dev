import "server-only";
import { requireEnv } from "@/lib/env.server";
import type { Translator } from "./types";

// TODO(question): DeepSeek 模型名与接口地址以开放平台当前文档为准，接入（T17）时核对。
const ENDPOINT = "https://api.deepseek.com/chat/completions";
const MODEL = "deepseek-chat";

const LANG_NAME = { en: "English", zh: "Simplified Chinese", vi: "Vietnamese", id: "Indonesian" } as const;

export const deepseekTranslator: Translator = {
  async translate({ text, from, to, glossary }) {
    const terms = glossary && Object.keys(glossary).length
      ? `\nUse this glossary strictly:\n${Object.entries(glossary).map(([a, b]) => `${a} => ${b}`).join("\n")}`
      : "";
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${requireEnv("DEEPSEEK_API_KEY")}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        messages: [
          {
            role: "system",
            content:
              `Translate the user's message${from === "auto" ? "" : ` from ${LANG_NAME[from]}`} to ${LANG_NAME[to]}. ` +
              "Output only the translation. Keep every token like ⟦0⟧ exactly as is, once each." +
              terms,
          },
          { role: "user", content: text },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`translate_provider_error: ${res.status}`);
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const out = json.choices?.[0]?.message?.content?.trim();
    if (!out) throw new Error("translate_provider_error: empty");
    return { text: out };
  },
};
