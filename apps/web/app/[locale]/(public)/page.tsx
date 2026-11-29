import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";

// 首页 — 任务 T07：接入 v_public_factories 图册与品类入口
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const tc = await getTranslations("category");
  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-4 bg-dots bg-dotgrid py-16">
        <h1 className="max-w-2xl text-xl font-medium tablet:text-2xl">{t("headline")}</h1>
        <p className="max-w-xl text-base text-gray-700">{t("subline")}</p>
        <div>
          <Link href="/factories" className="inline-flex min-h-touch items-center bg-ink px-6 text-sm text-paper">
            {t("browseFactories")}
          </Link>
        </div>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("categories")}</h2>
        <ul className="grid grid-cols-2 gap-4 tablet:grid-cols-3">
          {(["curtain", "sheer", "sofa"] as const).map((c) => (
            <li key={c} className="flex aspect-[4/3] items-end bg-gray-50 p-4 text-base">● {tc(c)}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
