import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";

/** 运营管理页（内容、图册、价格、收款、客服、用户等）只允许 admin。外壳由上层 (staff) 布局提供。 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireArea(locale as Locale, "admin");
  return <>{children}</>;
}
