import { describe, expect, it } from "vitest";
import { cartItemSchema, uuidLike } from "@/lib/validation/order";

/**
 * A08 回归：zod 的 .uuid() 要求版本位 1–5、变体位 8/9/a/b，
 * 而种子数据是全 0 版本位，导致下单校验必然失败。
 * 这里锁定“格式合法即接受”的契约，避免以后有人改回严格校验。
 */
describe("下单 id 校验（A08）", () => {
  it("接受种子数据的全 0 版本位 UUID", () => {
    expect(uuidLike.safeParse("00000000-0000-0000-0000-0000000c0001").success).toBe(true);
    expect(cartItemSchema.safeParse({ sku_id: "00000000-0000-0000-0000-0000000c0001", qty: 50 }).success).toBe(true);
  });

  it("接受标准 v4 UUID", () => {
    expect(uuidLike.safeParse("123e4567-e89b-42d3-a456-426614174000").success).toBe(true);
  });

  it("拒绝非 UUID 格式与注入片段", () => {
    for (const bad of ["", "abc", "00000000-0000-0000-0000-0000000c000", "1;drop table skus", "{00000000-0000-0000-0000-0000000c0001}"]) {
      expect(uuidLike.safeParse(bad).success).toBe(false);
    }
  });

  it("拒绝带空格的 id", () => {
    expect(uuidLike.safeParse(" 00000000-0000-0000-0000-0000000c0001").success).toBe(false);
  });
});
