import type { Tone } from "@/components/ui/Badge";

/**
 * 订单状态 → 状态点样式（10.4：不靠颜色，靠形状 + 文字）。
 * 客户订单列表与备货单列表共用，抽成纯函数便于单测。
 */
export function orderTone(status: string): Tone {
  if (status === "delivered" || status === "completed") return "done";
  if (status === "cancelled") return "todo";
  return "active";
}

/**
 * 备货单状态 → 状态点样式。qc_failed 用 alert（须附原因），closed 用 todo。
 */
export function dispatchTone(status: string): Tone {
  if (status === "received" || status === "batched" || status === "closed") return "done";
  if (status === "qc_failed") return "alert";
  return "active";
}
