import { setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";

// checkout — 任务 T09/T10（见 docs/FRAMEWORK.md 任务→文件对照表）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireArea(locale as Locale, "customer", "/checkout");
  return <PagePlaceholder titleKey="checkout" task="T09/T10" />;
}
