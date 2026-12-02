/**
 * 仓库入库（收货）页面的查询口径与状态判断（任务 6，只读版）。
 *
 * 隐私与价格边界（手册 21.3、0011、0014）：
 *  - 列表与详情头只读 sub_orders 的这几列，不读 factory_id 等无关字段；
 *  - 明细只从 v_warehouse_pick 取 sku_code 与 qty，**不取 order_no 与 recipient_code**；
 *  - 不读 sub_order_items 底表（仓库无权读，且含出厂价），不读 orders、skus 底表。
 * 列名集中在这里，并由单测检查不含客户资料与价格字段。
 *
 * 已知限制：sub_orders 的读取策略按角色放行、未按 warehouse_id 分仓，
 * 仓库目前能看到所有仓库的待收货备货单。只有一个仓库时可接受；多仓库前需另做迁移。
 */

/** 待收货的备货单状态：工厂已发往仓库。 */
export const INBOUND_STATUS = "shipped_to_warehouse";

/** 列表与详情头读取 sub_orders 的列。 */
export const INBOUND_SUB_ORDER_COLUMNS =
  "id, ref_no, status, expected_arrival_date, domestic_carrier, domestic_tracking_no";

/** 明细读取 v_warehouse_pick 的列：只要 SKU 编码与数量。 */
export const INBOUND_LINE_COLUMNS = "sku_code, qty";

export type InboundSubOrder = {
  id: string;
  ref_no: string;
  status: string;
  expected_arrival_date: string | null;
  domestic_carrier: string | null;
  domestic_tracking_no: string | null;
};

export type InboundLine = { sku_code: string; qty: number | string };

export type InboundDetailState =
  | { kind: "load_failed" }
  | { kind: "not_found" }
  | { kind: "anomaly" }
  | { kind: "ok"; lines: { sku_code: string; qty: number }[]; totalQty: number };

/**
 * 判断详情页该显示什么，区分"读取出错""备货单不存在""数据异常"三种情况。
 * 一张备货单必定对应一张订单（sub_order_links 以 sub_order_id 为主键），
 * 所以查不到明细不是"空"，而是数据异常：显示提示并且不允许收货。
 */
export function resolveInboundDetail(input: {
  subOrderError: boolean;
  subOrderFound: boolean;
  linesError: boolean;
  lines: InboundLine[] | null;
}): InboundDetailState {
  if (input.subOrderError) return { kind: "load_failed" };
  if (!input.subOrderFound) return { kind: "not_found" };
  if (input.linesError) return { kind: "load_failed" };
  const raw = input.lines ?? [];
  if (raw.length === 0) return { kind: "anomaly" };

  const lines = raw.map((l) => ({ sku_code: l.sku_code, qty: Number(l.qty) }));
  if (lines.some((l) => !Number.isFinite(l.qty))) return { kind: "anomaly" };
  const totalQty = Math.round(lines.reduce((sum, l) => sum + l.qty, 0) * 1000) / 1000;
  return { kind: "ok", lines, totalQty };
}
