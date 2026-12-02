import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { getPage } from "@/lib/cms/content";
import { pick } from "@/lib/i18n/pick";
import { PageHero } from "@/components/site/PageHero";
import { Prose } from "@/components/site/ContentBlocks";
import type { Locale } from "@/lib/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const page = await getPage("about");
  return { title: pick(page.title, locale as Locale) };
}

// 平台介绍（内容在后台“网站内容 → 平台介绍”编辑）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const ts = await getTranslations("site");
  const th = await getTranslations("home");
  const page = await getPage("about");
  const title = pick(page.title, l);
  return (
    <>
      <PageHero crumbs={[{ href: "/", label: ts("nav.home") }, { label: title }]} eyebrow={ts("nav.aboutGroup")}
        title={title} summary={pick(page.summary, l)} image={page.hero_url} tone="charcoal" />
      <section className="mx-auto grid max-w-6xl gap-12 px-4 py-16 desktop:grid-cols-[2fr_1fr]">
        <Prose text={pick(page.body, l)} />
        <aside className="flex flex-col gap-px self-start bg-gray-100">
          {(["mills", "qc", "offices"] as const).map((k) => (
            <div key={k} className="flex flex-col gap-1 bg-paper p-5">
              <span className="font-display text-xl text-accent-deep">{th(`stats.${k}.value`)}</span>
              <span className="text-xs text-gray-700">{th(`stats.${k}.label`)}</span>
            </div>
          ))}
        </aside>
      </section>
      <section className="mx-auto max-w-6xl px-4">
        <div className="grid gap-px bg-gray-100 tablet:grid-cols-3">
          {(["manufacturers", "showrooms", "offices"] as const).map((k) => (
            <Link key={k} href={`/${k}`} className="group flex flex-col gap-2 bg-sand p-6 hover:bg-gray-50">
              <span className="font-display text-lg">{ts(`nav.${k}`)}</span>
              <span className="text-sm text-accent-deep">{ts("learnMore")} <span className="inline-block transition group-hover:translate-x-1">→</span></span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
