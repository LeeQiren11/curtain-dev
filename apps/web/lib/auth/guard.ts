import "server-only";
import { redirect } from "@/lib/i18n/navigation";
import type { Locale } from "@/lib/i18n/config";
import { getSession } from "./session";
import { AREA_ROLES, type Area, type Role } from "./roles";

/**
 * 页面级权限守卫（T04）。在各端的 layout.tsx 或 page.tsx 顶部调用：
 *   const session = await requireArea(locale, "factory");
 * 未登录 → /login?next=...；角色不符 → /403。
 * 注意：这只是“页面入口”拦截，真正的数据隔离靠数据库 RLS（第 5 章），两者缺一不可。
 */
export async function requireArea(locale: Locale, area: Area, nextPath?: string) {
  // 客户以外的角色统一从后台登录页（/admin/login）登录
  return requireRoles(locale, AREA_ROLES[area], nextPath, area === "customer" ? "/login" : "/admin/login");
}

export async function requireRoles(locale: Locale, roles: readonly Role[], nextPath?: string, loginPath = "/admin/login") {
  const session = await getSession();
  if (!session) {
    const query = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
    return redirect({ href: `${loginPath}${query}`, locale });
  }
  if (!roles.includes(session.role)) {
    return redirect({ href: "/403", locale });
  }
  return session;
}
