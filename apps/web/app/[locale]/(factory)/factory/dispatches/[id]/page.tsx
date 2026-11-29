import { setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";

// factoryDispatch — 任务 T12（见 docs/FRAMEWORK.md 任务→文件对照表）
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PagePlaceholder titleKey="factoryDispatch" task="T12" />;
}
