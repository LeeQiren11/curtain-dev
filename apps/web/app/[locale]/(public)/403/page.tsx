import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";

// 越权访问统一跳转到这里（T04）
export default async function ForbiddenPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("forbidden");
  return (
    <section className="flex flex-col items-start gap-4 py-16">
      <span aria-hidden className="text-xl">■</span>
      <h1 className="text-xl font-medium">{t("title")}</h1>
      <p className="text-gray-700">{t("body")}</p>
      <Link href="/" className="inline-flex min-h-touch items-center border border-ink px-4 text-sm">{t("home")}</Link>
    </section>
  );
}
