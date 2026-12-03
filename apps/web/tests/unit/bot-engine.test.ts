import { describe, expect, it } from "vitest";
import { buildSystemPrompt, matchFaq, parseModelReply, pickText, wantsHuman, type FaqEntry } from "@/lib/bot/engine";

const FAQ: FaqEntry[] = [
  { id: "1", question: { zh: "遮光布有哪几种？", en: "Blackout types?" }, answer: { zh: "三种", en: "Three types" }, keywords: ["遮光", "blackout", "cản sáng"] },
  { id: "2", question: { zh: "海运要多久？", en: "Sea freight time?" }, answer: { zh: "3–18 天", en: "3–18 days" }, keywords: ["海运", "sea freight", "đường biển", "pengiriman laut"] },
];

describe("在线咨询机器人", () => {
  it("识别要人工的说法（四种语言）", () => {
    for (const s of ["转人工客服", "I want a human", "Gặp nhân viên tư vấn", "Bicara dengan agen manusia"]) expect(wantsHuman(s)).toBe(true);
    expect(wantsHuman("遮光布多少钱")).toBe(false);
  });

  it("关键词匹配知识库，中文、越南语都能命中", () => {
    expect(matchFaq("你们的遮光布是三层的吗", FAQ)?.entry.id).toBe("1");
    expect(matchFaq("Vận chuyển đường biển mất bao lâu?", FAQ)?.entry.id).toBe("2");
    expect(matchFaq("hello", FAQ)).toBeNull();
  });

  it("模型输出 HANDOFF 或空时转人工，并去掉思考过程", () => {
    expect(parseModelReply("HANDOFF")).toBeNull();
    expect(parseModelReply("")).toBeNull();
    expect(parseModelReply("<think>x</think>\nThree types")).toBe("Three types");
  });

  it("系统提示包含知识库与转人工规则", () => {
    const p = buildSystemPrompt(FAQ);
    expect(p).toContain("Three types");
    expect(p).toContain("HANDOFF");
  });

  it("按语言取答案，缺失时回退英文", () => {
    expect(pickText({ zh: "三种", en: "Three" }, "zh")).toBe("三种");
    expect(pickText({ zh: "三种", en: "Three" }, "vi")).toBe("Three");
  });
});
