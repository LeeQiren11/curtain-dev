import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { InternalShell } from "@/components/layout/InternalShell";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";

const NAV = [
  { href: "/admin/factories", titleKey: "adminFactories" },
  { href: "/admin/products", titleKey: "adminProducts" },
  { href: "/admin/pricing", titleKey: "adminPricing" },
  { href: "/admin/countries", titleKey: "adminCountries" },
  { href: "/admin/users", titleKey: "adminUsers" },
  { href: "/admin/audit", titleKey: "adminAudit" },
];

/** admin 端：进入任何页面前先校验角色（T04）。数据隔离仍以 RLS 为准。 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireArea(locale as Locale, "admin");
  return (
    <InternalShell area="admin" nav={NAV}>
      {children}
    </InternalShell>
  );
}
