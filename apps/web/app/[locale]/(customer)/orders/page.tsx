import { setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";
import { requireArea } from "@/lib/auth/guard";
import { requireStageAOpen } from "@/lib/stage/guard";
import type { Locale } from "@/lib/i18n/config";

// orders — 任务 T15（见 docs/FRAMEWORK.md 任务→文件对照表）
// 阶段 A：订单入口关闭，直接访问回首页（手册 A2）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  requireStageAOpen(locale);
  await requireArea(locale as Locale, "customer", "/orders");
  return <PagePlaceholder titleKey="orders" task="T15" />;
}
