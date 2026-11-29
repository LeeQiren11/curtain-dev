import { describe, expect, it } from "vitest";
import { pick, unreviewedLocales } from "@/lib/i18n/pick";

describe("业务内容取值 pick（7.3、7.4）", () => {
  const name = { zh: "遮光布", en: "Blackout", vi: "Vải cản sáng" };
  it("当前语言 → en → zh", () => {
    expect(pick(name, "vi")).toBe("Vải cản sáng");
    expect(pick(name, "id")).toBe("Blackout");
    expect(pick({ zh: "遮光布" }, "id")).toBe("遮光布");
  });
  it("未校对的机翻默认不显示，回退英文", () => {
    const unreviewed = unreviewedLocales({ vi: "needs_review" });
    expect(pick(name, "vi", { unreviewed })).toBe("Blackout");
    expect(pick(name, "vi", { unreviewed, allowMachine: true })).toBe("Vải cản sáng");
  });
});
