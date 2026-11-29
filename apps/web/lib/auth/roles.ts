/** 角色（手册第 5 章）。名称与数据库枚举 user_role 完全一致。 */
export const ROLES = ["customer", "factory", "warehouse", "finance", "cs", "cs_lead", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** 各端路由前缀 → 允许访问的角色。admin 可进入全部内部端（1.1：管理员看全部）。 */
export const AREA_ROLES = {
  customer: ["customer"],
  factory: ["factory", "admin"],
  warehouse: ["warehouse", "admin"],
  finance: ["finance", "admin"],
  cs: ["cs", "cs_lead", "admin"],
  admin: ["admin"],
} as const satisfies Record<string, readonly Role[]>;
export type Area = keyof typeof AREA_ROLES;

/** 登录后按角色跳转的入口（T04） */
export const ROLE_HOME: Record<Role, string> = {
  customer: "/orders",
  factory: "/factory/dispatches",
  warehouse: "/warehouse/inbound",
  finance: "/finance/payments",
  cs: "/cs/inbox",
  cs_lead: "/cs/inbox",
  admin: "/admin/factories",
};

/** 需要登录的路径前缀（不含语言前缀），proxy.ts 只对这些路径刷新会话 */
export const PROTECTED_PREFIXES = [
  "/checkout",
  "/orders",
  "/account",
  "/factory",
  "/warehouse",
  "/finance",
  "/cs",
  "/admin",
];

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}
