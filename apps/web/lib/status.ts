import type { Tone } from "@/components/ui/Badge";

/**
 * 状态值 → 图形（10.4）与 i18n 键（8.4）。状态值本身不直接展示给用户。
 * 状态值清单与数据库枚举/约束完全一致（6.2、6.3），新增状态值须先改手册。
 */
export const ORDER_STATUS = ["pending_payment", "payment_review", "confirmed", "in_fulfillment", "shipped", "delivered", "completed", "cancelled"] as const;
export const PAYMENT_STATE = ["unpaid", "first_review", "first_confirmed", "balance_review", "fully_paid"] as const;
export const REVIEW_STATUS = ["pending", "submitted", "partial", "approved", "rejected"] as const;
export const SUB_ORDER_STATUS = ["dispatched", "accepted", "in_production", "shipped_to_warehouse", "received", "qc_failed", "ready_for_batch", "batched", "closed"] as const;
export const BATCH_STATUS = ["packing", "gps_attached", "export_customs", "in_transit", "dest_customs", "delivered"] as const;
export const CUSTOMS_NODES = ["pending_export", "exported", "released", "dest_clearing", "cleared"] as const;

export type OrderStatus = (typeof ORDER_STATUS)[number];
export type PaymentState = (typeof PAYMENT_STATE)[number];
export type ReviewStatus = (typeof REVIEW_STATUS)[number];
export type SubOrderStatus = (typeof SUB_ORDER_STATUS)[number];
export type BatchStatus = (typeof BATCH_STATUS)[number];

export function reviewTone(s: ReviewStatus): Tone {
  switch (s) {
    case "approved": return "done";
    case "submitted":
    case "partial": return "active";
    case "rejected": return "alert";
    default: return "todo";
  }
}

export function orderTone(s: OrderStatus): Tone {
  if (s === "completed" || s === "delivered") return "done";
  if (s === "cancelled") return "alert";
  if (s === "pending_payment") return "todo";
  return "active";
}

export function subOrderTone(s: SubOrderStatus): Tone {
  if (s === "qc_failed") return "alert";
  if (s === "closed" || s === "batched") return "done";
  if (s === "dispatched") return "todo";
  return "active";
}

/** 有序状态列表中，按当前值得到每个节点的图形 */
export function progressTones<T extends string>(all: readonly T[], current: T): Tone[] {
  const idx = all.indexOf(current);
  return all.map((_, i) => (i < idx ? "done" : i === idx ? "active" : "todo"));
}
