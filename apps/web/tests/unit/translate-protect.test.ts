import { describe, expect, it } from "vitest";
import { protect, restore } from "@/lib/translate/protect";

describe("翻译占位符保护（12.4）", () => {
  it("订单号、付款备注码、金额、数量都被替换为占位符", () => {
    const { masked, tokens } = protect("订单 SO261127-0001 请用备注码 PAY-VN-240001 转账 USD 1,250.50，共 120 米");
    expect(tokens).toEqual(["SO261127-0001", "PAY-VN-240001", "USD 1,250.50", "120"]);
    expect(masked).not.toMatch(/\d{2,}/);
  });

  it("还原后数字与编号逐字不变", () => {
    const { masked, tokens } = protect("Pay 30% deposit for SO261127-0001");
    const fake = masked.replace("Pay", "Thanh toán").replace("deposit for", "tiền cọc cho");
    expect(restore(fake, tokens)).toBe("Thanh toán 30% tiền cọc cho SO261127-0001");
  });

  it("译文丢失或重复占位符时返回 null（调用方回退原文）", () => {
    const { tokens } = protect("qty 5 and 6");
    expect(restore("số lượng ⟦0⟧", tokens)).toBeNull();
    expect(restore("⟦0⟧ ⟦0⟧ ⟦1⟧", tokens)).toBeNull();
  });
});
