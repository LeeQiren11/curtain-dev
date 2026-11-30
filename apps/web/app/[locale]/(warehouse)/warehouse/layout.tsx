import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { InternalShell } from "@/components/layout/InternalShell";
import { requireArea } from "@/lib/auth/guard";
import { AREA_ROLES } from "@/lib/auth/roles";
import { redirect } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import type { Locale } from "@/lib/i18n/config";

const NAV = [
  { href: "/warehouse/inbound", titleKey: "whInbound" },
  { href: "/warehouse/batches", titleKey: "whBatches" },
];

export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const l = locale as Locale;
  const sites = await currentSitesAccount();
  if (sites.status === "unavailable") {
    await requireArea(l, "warehouse");
  } else if (sites.status === "anonymous") {
    return redirect({ href: "/login", locale: l });
  } else if (sites.status === "denied" || !AREA_ROLES.warehouse.some((role) => role === sites.account.role)) {
    return redirect({ href: "/403", locale: l });
  }
  return (
    <InternalShell area="warehouse" nav={NAV}>
      {children}
    </InternalShell>
  );
}
