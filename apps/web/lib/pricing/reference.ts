/**
 * 价格展示工具（1.4）。
 * 规则：售价由数据库函数 recompute_sell_price 计算并存入 sku_prices（4 位小数）；
 * 订单金额、定金、尾款由 fn_create_order 在数据库中计算。前端只做“展示”，不得自行计算应付金额。
 */

/** 页面上显示的 USD 售价保留 2 位（6.1：存 4 位、显示 2 位） */
export function displayUsd(sellPriceUsd: number): number {
  return Math.round(sellPriceUsd * 100) / 100;
}

/** 按国家展示的本币“参考价”（VND/IDR），汇率取 fx_rates 最新一条；仅供参考，以下单锁定汇率为准 */
export function referenceLocal(sellPriceUsd: number, usdToLocal: number): number {
  return sellPriceUsd * usdToLocal;
}
