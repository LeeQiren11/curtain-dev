import { setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";

// order — 任务 T15（见 docs/FRAMEWORK.md 任务→文件对照表）
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireArea(locale as Locale, "customer", "/orders");
  return <PagePlaceholder titleKey="order" task="T15" />;
}
