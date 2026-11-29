import { setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

// finSettlements — 任务 T13（只读）/T23（见 docs/FRAMEWORK.md 任务→文件对照表）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PagePlaceholder titleKey="finSettlements" task="T13（只读）/T23" />;
}
