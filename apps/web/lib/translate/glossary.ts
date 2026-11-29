import type { Lang } from "./types";

/**
 * 行业术语表（12.4）：四种语言各一份，由业务人员校对。
 * TODO(question): 各语言译名需业务人员提供并校对，框架只放术语键（中文）。
 */
export const GLOSSARY_TERMS = [
  "克重", "幅宽", "遮光率", "阻燃", "起订量", "含税价", "定金", "尾款", "拼柜", "清关",
] as const;

export const GLOSSARY: Record<Lang, Partial<Record<(typeof GLOSSARY_TERMS)[number], string>>> = {
  zh: Object.fromEntries(GLOSSARY_TERMS.map((t) => [t, t])),
  en: {},
  vi: {},
  id: {},
};

/** 生成 from→to 的术语映射，供 Translator.translate 的 glossary 参数使用 */
export function glossaryFor(from: Lang, to: Lang): Record<string, string> {
  const out: Record<string, string> = {};
  for (const term of GLOSSARY_TERMS) {
    const src = GLOSSARY[from][term];
    const dst = GLOSSARY[to][term];
    if (src && dst) out[src] = dst;
  }
  return out;
}
