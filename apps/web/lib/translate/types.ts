/** 翻译适配层接口（12.4）——固定不变，换供应商只新增实现文件。 */
export type Lang = "en" | "zh" | "vi" | "id";

export interface Translator {
  translate(input: {
    text: string;
    from: "auto" | Lang;
    to: Lang;
    glossary?: Record<string, string>; // 行业术语表
  }): Promise<{ text: string; detectedFrom?: string }>;
}
