/**
 * 订单本币金额（列表页与详情页共用口径）。
 *
 * 数据库在下单时以 round(total_usd * fx_usd_to_local, 2) 生成本币金额
 * （0008_orders_flow.sql 的 fn_create_order），此处保持同一口径：
 *   - currency 为 USD 时不乘汇率：美元是基准，fx_rates 中也没有 USD，fx 视为 1；
 *   - 其余币种：total_usd × fx_usd_to_local，四舍五入到 2 位小数。
 * 显示层再由 formatMoney 按币种决定小数位（VND/IDR 无小数，USD 2 位）。
 */
export function orderLocalAmount(totalUsd: number, currency: string, fxUsdToLocal: number): number {
  if (currency === "USD") return totalUsd;
  return Math.round((totalUsd * fxUsdToLocal) * 100) / 100;
}
