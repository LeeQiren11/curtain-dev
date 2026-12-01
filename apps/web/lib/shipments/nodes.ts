/**
 * 物流节点定义（人工进度，替代 GPS）。
 *
 * 顺序即业务顺序，客服录入页按这个顺序排下拉选项，客户端时间线按 occurred_at 排。
 * 与数据库 0012 的 check 约束保持一致——两边不同步会导致"页面能选、数据库拒绝"。
 */
export const SHIPMENT_NODES = [
  "preparing",
  "packing",
  "dispatched_cn",
  "export_customs",
  "loading",
  "departed",
  "in_transit",
  "arrived",
  "dest_customs",
  "out_for_delivery",
  "delivered",
] as const;

export type ShipmentNode = (typeof SHIPMENT_NODES)[number];

/** 进度百分比：用于给客户一个粗略的"到哪一步了"，不做精确到天的预测。 */
export function nodeProgress(node: string): number {
  const index = SHIPMENT_NODES.indexOf(node as ShipmentNode);
  if (index < 0) return 0;
  return Math.round(((index + 1) / SHIPMENT_NODES.length) * 100);
}
