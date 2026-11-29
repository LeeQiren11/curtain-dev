import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/i18n/format";

describe("金额格式（7.5）", () => {
  it("VND 与 IDR 不显示小数", () => {
    expect(formatMoney(308641.5, "VND", "vi")).not.toMatch(/[,.]\d{1,2}\s?₫?$/);
    expect(formatMoney(197530.9, "IDR", "id")).not.toMatch(/,\d{2}$/);
  });
  it("USD 显示 2 位小数", () => {
    expect(formatMoney(12.3456, "USD", "en")).toBe("$12.35");
  });
});
