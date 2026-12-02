/**
 * 阶段 A 入口开关（手册 A2）。
 *
 * 阶段 A 只对访客开放公开图册；注册、购物车、结算、订单入口一律关闭，
 * 员工登录保留但导航不露出（员工直接访问 /login 仍可登录）。
 *
 * 2026-12-03：开关从代码常量改为构建期变量 NEXT_PUBLIC_STAGE_B_OPEN（负责人批准）。
 * 原因：阶段 B 代码已合入 main，若仍写死为开放，发布 main 就会在合规页、发信邮箱、
 * 真实收款账户就绪之前对公众开放注册。改为配置后，发布代码与开放入口成为两个独立动作。
 *
 * 取值规则（fail-closed）：只有明确写 "true" 才开放；未填、空白、拼错或任何其他值一律关闭。
 *
 * 为什么用 NEXT_PUBLIC_ 前缀：导航（SiteHeader、AuthForm）是浏览器端组件。
 * Next.js 在构建时把字面量 process.env.NEXT_PUBLIC_STAGE_B_OPEN 同时内联进服务端与浏览器端，
 * 两边读到的值必然相同，不会出现"导航隐藏了但页面还能进"的缺口。
 * 代价：改这个值需要重新构建并发布，不能只改运行时变量。
 *
 * 开门后的另一道保护仍在：没有真实收款账户的国家无法下单（网页层 lib/payments/accounts.ts，
 * 数据库层 0013 的 fn_has_usable_payment_account）。
 */

/** 解析阶段 B 开关。只有去掉首尾空白、忽略大小写后等于 "true" 才返回 true。 */
export function parseStageBOpen(raw: string | undefined | null): boolean {
  return typeof raw === "string" && raw.trim().toLowerCase() === "true";
}

/** true = 阶段 A 入口锁定（默认）；false = 阶段 B 已开放。 */
// 必须写成字面量 process.env.NEXT_PUBLIC_STAGE_B_OPEN，Next.js 才会在构建时内联。
export const ENTRY_LOCKDOWN = !parseStageBOpen(process.env.NEXT_PUBLIC_STAGE_B_OPEN);

/** 阶段 A 关闭的客户端路由（不含语言前缀）。登录不在其中。 */
export const LOCKED_PATHS = ["/register", "/cart", "/checkout", "/orders"] as const;
