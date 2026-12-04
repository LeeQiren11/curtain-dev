import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";

/** 本地化 404：页面不存在、产品已下架、链接写错时显示。 */
export default function NotFound() {
  const t = useTranslations("notFound");
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-xl flex-col items-start justify-center gap-4 px-4 py-16">
      <span aria-hidden className="text-xl">■</span>
      <p className="text-sm text-gray-700">404</p>
      <h1 className="font-display text-2xl font-medium">{t("title")}</h1>
      <p className="text-gray-700">{t("body")}</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/" className="inline-flex min-h-touch items-center border border-ink px-4 text-sm">{t("home")}</Link>
        <Link href="/factories" className="inline-flex min-h-touch items-center px-4 text-sm underline underline-offset-4">{t("browse")}</Link>
      </div>
    </main>
  );
}
