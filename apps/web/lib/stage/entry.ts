/**
 * 阶段 A 入口开关（手册 A2）。
 *
 * 阶段 A 只对访客开放公开图册；注册、购物车、结算、订单入口一律关闭，
 * 员工登录保留但导航不露出（员工直接访问 /login 仍可登录）。
 * 阶段 B 开放时把 ENTRY_LOCKDOWN 改为 false，导航与页面守卫都不必改动。
 *
 * 2026-12-02：负责人批准进入阶段 B，已置为 false。
 * 开门的安全前提由 lib/payments/accounts.ts 保证：没有真实收款账户的国家无法下单，
 * 客户最多看到"暂未开放"，不会拿到占位账号去打款。
 *
 * 刻意写成代码常量而不是环境变量：导航是客户端组件，读不到非 NEXT_PUBLIC_ 前缀的变量，
 * 若用环境变量，客户端与服务端可能读到不同的值，出现“导航隐藏了但页面还能进”的缺口。
 */
export const ENTRY_LOCKDOWN = false;

/** 阶段 A 关闭的客户端路由（不含语言前缀）。登录不在其中。 */
export const LOCKED_PATHS = ["/register", "/cart", "/checkout", "/orders"] as const;
