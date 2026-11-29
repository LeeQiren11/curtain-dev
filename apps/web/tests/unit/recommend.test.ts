import { describe, expect, it } from "vitest";
import { recommendLocale } from "@/lib/i18n/recommend";

describe("国家语言推荐 recommendLocale（7.2）", () => {
  it("当前语言已在允许列表内则保持不变", () => {
    expect(recommendLocale({ current: "vi", defaultLocale: "vi", allowed: ["vi", "en", "zh"] })).toBe("vi");
    expect(recommendLocale({ current: "zh", defaultLocale: "id", allowed: ["id", "en", "zh"] })).toBe("zh");
  });
  it("当前语言不在允许列表，用国家默认语言", () => {
    // VN 默认 vi，用户当前是 id（VN 不允许 id）
    expect(recommendLocale({ current: "id", defaultLocale: "vi", allowed: ["vi", "en", "zh"] })).toBe("vi");
    // ID 默认 id，用户当前是 vi
    expect(recommendLocale({ current: "vi", defaultLocale: "id", allowed: ["id", "en", "zh"] })).toBe("id");
  });
  it("默认语言非法时回退 en", () => {
    // 当前语言 vi 不在 allowed，且 default_locale 非法 → 回退 en
    expect(recommendLocale({ current: "vi", defaultLocale: "xx", allowed: ["en", "zh"] })).toBe("en");
  });
});
