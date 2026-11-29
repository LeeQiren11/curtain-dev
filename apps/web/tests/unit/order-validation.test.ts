import { describe, expect, it } from "vitest";
import { cartItemSchema, createOrderSchema } from "@/lib/validation/order";

const SKU = "123e4567-e89b-42d3-a456-426614174000";

describe("下单校验（T09：不信任浏览器价格）", () => {
  it("购物车项只接受 sku_id 与数量，拒绝价格字段", () => {
    // 带 price 字段应被 zod 剔除（strip），最终只保留 sku_id/qty
    const r = cartItemSchema.parse({ sku_id: SKU, qty: 3, price: 999 });
    expect(r).toEqual({ sku_id: SKU, qty: 3 });
    expect("price" in r).toBe(false);
  });

  it("数量必须为正数，且不超过上限", () => {
    expect(() => cartItemSchema.parse({ sku_id: SKU, qty: 0 })).toThrow();
    expect(() => cartItemSchema.parse({ sku_id: SKU, qty: -5 })).toThrow();
    expect(() => cartItemSchema.parse({ sku_id: SKU, qty: 2_000_000 })).toThrow();
  });

  it("完整订单 schema 校验国家、付款方案、收货信息", () => {
    const ok = createOrderSchema.parse({
      cart: [{ sku_id: SKU, qty: 50 }],
      country: "VN",
      plan: "deposit30",
      consignee: { name: "Nguyen", phone: "0900000000", address: "123 Street", city: "Hanoi" },
    });
    expect(ok.country).toBe("VN");
    expect(ok.plan).toBe("deposit30");
  });

  it("空购物车被拒绝", () => {
    expect(() =>
      createOrderSchema.parse({ cart: [], country: "VN", plan: "full", consignee: { name: "A", phone: "1", address: "x", city: "y" } }),
    ).toThrow();
  });
});
