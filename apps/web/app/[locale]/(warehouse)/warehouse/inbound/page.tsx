import { setRequestLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/EmptyState";

// whInbound — 仓库收货（最小真实页）。收货功能开发中，暂不读数据。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("warehouse");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("inboundTitle")}</h1>
      <p className="text-sm text-gray-500">{t("inboundHint")}</p>
      <EmptyState title={t("inboundComingSoon")} />
    </div>
  );
}
