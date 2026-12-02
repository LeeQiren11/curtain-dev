import { setRequestLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/EmptyState";
import { Link } from "@/lib/i18n/navigation";

// csInbox — 客服收件箱（最小真实页）。功能开发中，引导到已有的物流进度登记。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("cs");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("inboxTitle")}</h1>
      <p className="text-sm text-gray-500">{t("inboxHint")}</p>
      <EmptyState
        title={t("inboxComingSoon")}
        action={
          <Link href="/cs/shipments" className="inline-flex min-h-touch items-center bg-ink px-6 text-sm text-paper">
            {t("goShipments")}
          </Link>
        }
      />
    </div>
  );
}
