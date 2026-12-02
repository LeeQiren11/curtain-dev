import { describe, expect, it } from "vitest";
import { orderLocalAmount } from "@/lib/order/money";
import { formatMoney } from "@/lib/i18n/format";

describe("orderLocalAmount（订单本币金额口径，与 fn_create_order 一致）", () => {
  it("VND 按汇率换算：120 美元 → 3,000,000 越南盾", () => {
    expect(orderLocalAmount(120, "VND", 25000)).toBe(3000000);
  });

  it("IDR 按汇率换算", () => {
    expect(orderLocalAmount(120, "IDR", 16000)).toBe(1920000);
  });

  it("币种为美元时不乘汇率（fx 视为 1）", () => {
    expect(orderLocalAmount(120, "USD", 25000)).toBe(120);
  });

  it("汇率为非整数时仍正确换算", () => {
    expect(orderLocalAmount(100, "VND", 25432.7)).toBe(2543270);
  });

  it("金额四舍五入到 2 位小数（与数据库 round(x,2) 一致）", () => {
    expect(orderLocalAmount(0.333, "CNY", 7.1)).toBe(2.36);
  });

  it("美元订单即使传入非 1 汇率，结果仍等于美元本身", () => {
    expect(orderLocalAmount(120, "USD", 16000)).toBe(120);
  });
});

describe("列表金额显示（计算 + 格式化组合）", () => {
  it("VND 无小数", () => {
    const local = orderLocalAmount(120, "VND", 25000);
    expect(formatMoney(local, "VND", "vi")).not.toMatch(/,\d{2}\s?₫$/);
    expect(local).toBe(3000000);
  });

  it("IDR 无小数", () => {
    const local = orderLocalAmount(120, "IDR", 16000);
    expect(formatMoney(local, "IDR", "id")).not.toMatch(/,\d{2}$/);
  });

  it("USD 本身不乘汇率并显示 2 位小数", () => {
    const local = orderLocalAmount(120, "USD", 25000);
    expect(formatMoney(local, "USD", "en")).toBe("$120.00");
  });
});
