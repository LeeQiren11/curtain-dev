import { getTranslations, setRequestLocale } from "next-intl/server";
import { getItems, getPage } from "@/lib/cms/content";
import { pick } from "@/lib/i18n/pick";
import { PageHero } from "@/components/site/PageHero";
import { ItemCards, Prose } from "@/components/site/ContentBlocks";
import type { Locale } from "@/lib/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const page = await getPage("exhibitions");
  return { title: pick(page.title, locale as Locale) };
}

// 内容与条目都在后台编辑：网站内容 → exhibitions；条目 → exhibition
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const ts = await getTranslations("site");
  const [page, items] = await Promise.all([getPage("exhibitions"), getItems("exhibition")]);
  const title = pick(page.title, l);
  return (
    <>
      <PageHero crumbs={[{ href: "/", label: ts("nav.home") }, { href: "/about", label: ts("nav.aboutGroup") }, { label: title }]}
        eyebrow={ts("nav.aboutGroup")} title={title} summary={pick(page.summary, l)} image={page.hero_url} tone="champagne" />
      <section className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16">
        <Prose text={pick(page.body, l)} />
        <ItemCards items={items} locale={l} tones={["champagne", "ivory", "taupe"]} />
      </section>
    </>
  );
}
