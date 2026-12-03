import { describe, expect, it } from "vitest";
import { code39, isCode39Encodable } from "@/lib/barcode/code39";

describe("包装标签条码 Code 39", () => {
  it("订单号可编码，每个字符 5 条，含起止符", () => {
    const v = "SO261202-0001";
    expect(isCode39Encodable(v)).toBe(true);
    const { bars, width } = code39(v);
    expect(bars.length).toBe((v.length + 2) * 5);
    // 每字符 9 单元中 3 宽：宽=3 时每字符宽 6+9=15，另加字符间隔
    expect(width).toBe((v.length + 2) * 15 + (v.length + 1));
  });
  it("不支持的字符被拒绝", () => {
    expect(isCode39Encodable("订单")).toBe(false);
    expect(() => code39("a#b")).toThrow();
  });
});
