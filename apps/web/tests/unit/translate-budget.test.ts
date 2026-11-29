import { describe, expect, it, vi } from "vitest";
import { cacheKey, translateWithBudget, utcDayStart, type TranslationStore } from "@/lib/translate/core";
import type { Translator } from "@/lib/translate/types";

function memoryStore(): TranslationStore & { rows: { key: string; translated: string; provider: string; at: Date }[] } {
  const rows: { key: string; translated: string; provider: string; at: Date }[] = [];
  return {
    rows,
    async findCached(key) {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i]!.key === key) return rows[i]!.translated;
      return null;
    },
    async countBilledSince(since, provider) {
      return rows.filter((r) => r.provider === provider && r.at >= since).length;
    },
    async save(r) {
      rows.push({ key: r.cacheKey, translated: r.translated, provider: r.provider, at: new Date() });
    },
  };
}

const echoVi: Translator = {
  translate: vi.fn(async ({ text }) => ({ text: `[vi] ${text}` })),
};

describe("翻译缓存与每日上限（12.4、14.1 TRANSLATE_DAILY_LIMIT）", () => {
  it("相同文本第二次命中缓存，不再调用供应商", async () => {
    const store = memoryStore();
    const t = { translate: vi.fn(echoVi.translate) };
    const deps = { translator: t, provider: "deepseek", store, dailyLimit: 10 };
    const a = await translateWithBudget({ text: "订单 SO261127-0001", from: "zh", to: "vi" }, deps);
    const b = await translateWithBudget({ text: "订单 SO261127-0001", from: "zh", to: "vi" }, deps);
    expect(a).toMatchObject({ ok: true, cached: false, text: "[vi] 订单 SO261127-0001" });
    expect(b).toMatchObject({ ok: true, cached: true, text: "[vi] 订单 SO261127-0001" });
    expect(t.translate).toHaveBeenCalledTimes(1);
  });

  it("达到每日上限后回退原文并返回 translate_daily_limit；缓存命中仍可用", async () => {
    const store = memoryStore();
    const deps = { translator: echoVi, provider: "deepseek", store, dailyLimit: 1 };
    await translateWithBudget({ text: "hello", from: "en", to: "vi" }, deps);
    const over = await translateWithBudget({ text: "world", from: "en", to: "vi" }, deps);
    expect(over).toEqual({ ok: false, text: "world", code: "translate_daily_limit" });
    const cached = await translateWithBudget({ text: "hello", from: "en", to: "vi" }, deps);
    expect(cached).toMatchObject({ ok: true, cached: true });
  });

  it("设置了上限但存储不可用时拒绝翻译，不绕过上限", async () => {
    const r = await translateWithBudget({ text: "hi", from: "en", to: "zh" }, { translator: echoVi, provider: "deepseek", store: null, dailyLimit: 5 });
    expect(r).toMatchObject({ ok: false, code: "translate_store_unavailable", text: "hi" });
  });

  it("缓存键区分方向，按 UTC 自然日计数", () => {
    expect(cacheKey("a", "en", "vi")).not.toBe(cacheKey("a", "vi", "en"));
    expect(utcDayStart(new Date("2026-11-28T23:59:59Z")).toISOString()).toBe("2026-11-28T00:00:00.000Z");
  });
});
