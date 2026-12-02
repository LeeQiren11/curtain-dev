import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { InternalShell } from "@/components/layout/InternalShell";
import { requireRoles } from "@/lib/auth/guard";
import { STAFF_ROLES } from "@/lib/backoffice/nav";
import type { Locale } from "@/lib/i18n/config";

/** 后台（/admin 下除登录页外）：客户以外的内部角色都可进入工作台；管理页另由 (manage) 限定 admin。 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireRoles(locale as Locale, STAFF_ROLES, "/admin");
  return (
    <InternalShell role={session.role} email={session.email}>
      {children}
    </InternalShell>
  );
}
