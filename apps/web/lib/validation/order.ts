import { z } from "zod";
import { consigneeSchema } from "./consignee";

/**
 * 宽松 UUID 校验（A08）。
 *
 * zod 的 .uuid() 按 RFC 9562 校验版本位（1–5）与变体位（8/9/a/b），
 * 而种子数据与部分历史数据使用全 0 版本位（如 00000000-0000-0000-0000-0000000c0001），
 * 会被直接判为非法，导致用种子数据下单必然失败。
 *
 * 数据库列本身是 uuid 类型，真正的非法值在写入时即报错；
 * 这里只做“格式是否像 UUID”的防护（防注入与脏数据），因此接受任意版本位。
 * 不采用改写种子 id 的做法：既有 seed 与测试引用面较大，且 prod 数据不能靠改 id 迁移。
 */
const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidLike = z.string().regex(UUID_FORMAT, "invalid_uuid");

/** 购物车只提交 sku_id 和数量，绝不提交价格（6.2：不信任浏览器传来的任何价格）。 */
export const cartItemSchema = z.object({
  sku_id: uuidLike,
  qty: z.number().positive().max(1_000_000),
});

export const paymentPlanSchema = z.enum(["full", "deposit30", "deposit50"]);

export const createOrderSchema = z.object({
  cart: z.array(cartItemSchema).min(1).max(200),
  country: z.string().length(2),
  plan: paymentPlanSchema,
  consignee: consigneeSchema,
  customer_id: uuidLike.optional(), // 仅客服代客下单
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
