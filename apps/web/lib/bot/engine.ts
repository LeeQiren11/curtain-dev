/**
 * 在线咨询机器人的纯逻辑（不读数据库、不调网络，便于单测）。
 *
 * 规则：
 *   - 访客要求人工 → 转人工；
 *   - 能用 AI 时，把知识库交给模型，模型只按知识库作答，答不了输出 HANDOFF → 转人工；
 *   - 没有 AI（本地、额度用完、出错）时按关键词匹配知识库，匹配不到 → 转人工。
 */
export type FaqEntry = {
  id: string;
  question: Record<string, string>;
  answer: Record<string, string>;
  keywords: string[];
};

export type BotDecision =
  | { kind: "answer"; text: string; via: "ai" | "faq" }
  | { kind: "handoff"; reason: "asked" | "unknown" | "image" };

/** 访客明确要求人工（各语言常见说法） */
const HUMAN = /人工|真人|转接|客服人员|human|real person|live agent|talk to (an? )?(agent|person|someone)|operator|nhân viên|người thật|tư vấn viên|manusia|agen|operator|cs asli/i;

export function wantsHuman(text: string): boolean {
  return HUMAN.test(text);
}

function langOf(locale: string): "zh" | "en" | "vi" | "id" {
  return locale === "zh" || locale === "vi" || locale === "id" ? locale : "en";
}

/** 取某语言的文字，缺失时依次回退英文、中文、任一语言 */
export function pickText(t: Record<string, string>, locale: string): string {
  const l = langOf(locale);
  return t[l] || t.en || t.zh || Object.values(t).find(Boolean) || "";
}

function normalize(s: string): string {
  return s.toLowerCase().normalize("NFKC");
}

/**
 * 关键词打分：关键词出现在访客消息里得分（长关键词更可信）。
 * 中文没有空格，直接按子串匹配；拉丁文字按子串匹配已足够（关键词由后台维护）。
 */
export function matchFaq(text: string, faqs: FaqEntry[]): { entry: FaqEntry; score: number } | null {
  const q = normalize(text);
  if (q.trim().length < 2) return null;
  let best: { entry: FaqEntry; score: number } | null = null;
  for (const f of faqs) {
    let score = 0;
    for (const raw of f.keywords) {
      const k = normalize(raw.trim());
      if (k.length < 2) continue;
      if (q.includes(k)) score += k.length >= 4 ? 2 : 1;
    }
    if (score > 0 && (!best || score > best.score)) best = { entry: f, score };
  }
  return best;
}

/** 发给模型的系统提示：只依据知识库、用客户的语言、简短；答不了输出 HANDOFF */
export function buildSystemPrompt(faqs: FaqEntry[]): string {
  const kb = faqs
    .map((f, i) => `${i + 1}. Q: ${f.question.en || f.question.zh}\nA: ${f.answer.en || f.answer.zh}`)
    .join("\n");
  return [
    "You are the online assistant of Veluno, a B2B platform selling premium curtain fabrics and hotel-project blackout fabrics from Chinese mills to Southeast Asia (Vietnam, Malaysia, Indonesia, Thailand).",
    "Answer ONLY with facts from the knowledge base below. Do not invent prices, stock, discounts, dates or order status.",
    "Reply in the same language as the customer's last message (Chinese, English, Vietnamese, Indonesian or Thai). Keep it under 120 words, friendly and plain, no markdown headings.",
    "If the question is not covered by the knowledge base, asks for a quote, price, stock, a specific order, a complaint, or the customer wants a person, reply with exactly: HANDOFF",
    "",
    "Knowledge base:",
    kb,
  ].join("\n");
}

/** 清理模型输出；返回 null 表示应转人工 */
export function parseModelReply(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^\s*(assistant|veluno)\s*:\s*/i, "").trim();
  if (!text || /\bHANDOFF\b/.test(text)) return null;
  return text.slice(0, 1500);
}

/** 关键词回答（无 AI 时）：答案 + 一句“需要人工请回复人工” */
export function faqAnswer(entry: FaqEntry, locale: string, humanHint: string): string {
  return `${pickText(entry.answer, locale)}\n\n${humanHint}`;
}
