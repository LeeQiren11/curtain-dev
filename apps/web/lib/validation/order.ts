import { z } from "zod";
import { consigneeSchema } from "./consignee";

/** 购物车只提交 sku_id 和数量，绝不提交价格（6.2：不信任浏览器传来的任何价格）。 */
export const cartItemSchema = z.object({
  sku_id: z.string().uuid(),
  qty: z.number().positive().max(1_000_000),
});

export const paymentPlanSchema = z.enum(["full", "deposit30", "deposit50"]);

export const createOrderSchema = z.object({
  cart: z.array(cartItemSchema).min(1).max(200),
  country: z.string().length(2),
  plan: paymentPlanSchema,
  consignee: consigneeSchema,
  customer_id: z.string().uuid().optional(), // 仅客服代客下单
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
