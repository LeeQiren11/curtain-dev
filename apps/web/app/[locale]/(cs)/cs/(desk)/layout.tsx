import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { InternalShell } from "@/components/layout/InternalShell";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";

const NAV = [
  { href: "/cs/inbox", titleKey: "csInbox" },
  { href: "/cs/orders", titleKey: "csOrders" },
  { href: "/cs/quotes", titleKey: "csQuotes" },
  { href: "/cs/orders/new", titleKey: "csNewOrder" },
  { href: "/cs/shipments", titleKey: "csShipments" },
];

/** cs 端：进入任何页面前先校验角色（T04）。数据隔离仍以 RLS 为准。 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireArea(locale as Locale, "cs");
  return (
    <InternalShell area="cs" nav={NAV}>
      {children}
    </InternalShell>
  );
}
