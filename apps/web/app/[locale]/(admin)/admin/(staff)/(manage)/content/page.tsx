import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { PageHeader } from "@/components/site/PageHero";
import { getPage } from "@/lib/cms/content";
import { pick } from "@/lib/i18n/pick";
import { CMS_KINDS, SITE_SLUGS } from "@/lib/cms/types";
import type { Locale } from "@/lib/i18n/config";

// 网站内容总览：页面文字与头图、各类条目（轮播、办公室、展会、展厅、图册、合作酒店、客服）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("cmsAdmin");
  const tb = await getTranslations("backoffice");
  const pages = await Promise.all(SITE_SLUGS.map((s) => getPage(s)));
  return (
    <div className="flex flex-col gap-8">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: tb("nav.adminContent") }]} title={tb("nav.adminContent")} meta={t("contentIntro")} />
      <section className="flex flex-col gap-3">
        <h2 className="text-sm uppercase tracking-[0.2em] text-gray-500">{t("pagesTitle")}</h2>
        <ul className="grid gap-3 tablet:grid-cols-2 desktop:grid-cols-3">
          {pages.map((p) => (
            <li key={p.slug}>
              <Link href={`/admin/content/${p.slug}`} className="flex flex-col gap-1 border border-gray-100 bg-paper p-4 hover:border-accent">
                <span className="font-display text-lg">{pick(p.title, l) || p.slug}</span>
                <span className="text-xs text-gray-500">/{p.slug}</span>
                <span className="line-clamp-2 text-sm text-gray-700">{pick(p.summary, l)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm uppercase tracking-[0.2em] text-gray-500">{t("itemsTitle")}</h2>
        <ul className="grid gap-3 tablet:grid-cols-2 desktop:grid-cols-4">
          {CMS_KINDS.map((k) => (
            <li key={k}>
              <Link href={`/admin/cms/${k}`} className="flex flex-col gap-1 border border-gray-100 bg-paper p-4 hover:border-accent">
                <span className="text-base">{t(`kinds.${k}.title`)}</span>
                <span className="text-xs text-gray-500">{t(`kinds.${k}.desc`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
