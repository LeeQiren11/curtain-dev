import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { getItems, getPage } from "@/lib/cms/content";
import { pick } from "@/lib/i18n/pick";
import { PageHero } from "@/components/site/PageHero";
import { ItemCards, Prose } from "@/components/site/ContentBlocks";
import type { Locale } from "@/lib/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const page = await getPage("service");
  return { title: pick(page.title, locale as Locale) };
}

// 客服与付款说明：流程说明 + 客服条目（后台“客服”编辑）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const ts = await getTranslations("site");
  const [page, support] = await Promise.all([getPage("service"), getItems("support")]);
  const title = pick(page.title, l);
  return (
    <>
      <PageHero crumbs={[{ href: "/", label: ts("nav.home") }, { label: title }]} title={title}
        summary={pick(page.summary, l)} image={page.hero_url} tone="ivory">
        <div className="flex flex-wrap gap-3">
          <Link href="/factories" className="inline-flex min-h-touch items-center bg-paper px-6 text-sm text-ink">{ts("nav.catalog")}</Link>
          <Link href="/offices" className="inline-flex min-h-touch items-center border border-white/70 px-6 text-sm">{ts("nav.offices")}</Link>
        </div>
      </PageHero>
      <section className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16">
        <Prose text={pick(page.body, l)} />
        {support.length > 0 && (
          <>
            <h2 className="font-display text-xl">{ts("supportTitle")}</h2>
            <ItemCards items={support} locale={l} tones={["ivory", "sage"]} />
          </>
        )}
      </section>
    </>
  );
}
