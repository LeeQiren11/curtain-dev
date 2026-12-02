import { z } from "zod";

/**
 * orders.consignee（jsonb）的结构。前后端共用（第 3 章：react-hook-form + zod）。
 * v_warehouse_pick 只输出匿名代号 recipient_code，不输出客户资料（name/phone/address/city/postal_code，见 0014）。
 * TODO(question): consignee 的字段清单手册未逐项列出，此为框架默认，请项目负责人确认。
 */
export const consigneeSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(5).max(40),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(1).max(120),
  postal_code: z.string().trim().max(20).optional(),
  tax_id: z.string().trim().max(40).optional(),
});
export type Consignee = z.infer<typeof consigneeSchema>;
