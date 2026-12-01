import { setRequestLocale, getTranslations } from "next-intl/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { EmptyState } from "@/components/ui/EmptyState";
import { NewOrderClient } from "@/components/cs/NewOrderClient";

// csNewOrder — 任务 T11/代客下单（11.5）。客户通常通过聊天软件报需求，由客服在网页建单。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("csOrderForm");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("title")}</h1>
      <p className="text-sm text-gray-500">{t("hint")}</p>
      <NewOrderClient />
    </div>
  );
}
