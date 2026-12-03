import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/site/PageHero";

// 隐私政策与数据删除说明（Facebook/Google/Apple 登录上线要求提供此地址）。
const SECTIONS = ["collect", "social", "use", "share", "delete", "contact"] as const;

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("privacy");
  const ts = await getTranslations("site");
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6 py-4">
      <Breadcrumbs crumbs={[{ href: "/", label: ts("nav.home") }, { label: t("title") }]} />
      <h1 className="font-display text-3xl font-medium">{t("title")}</h1>
      <p className="text-sm text-gray-700">{t("intro")}</p>
      {SECTIONS.map((s) => (
        <section key={s} id={s} className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{t(`${s}.title`)}</h2>
          <p className="text-sm leading-relaxed text-gray-700">{t(`${s}.body`)}</p>
        </section>
      ))}
    </article>
  );
}
