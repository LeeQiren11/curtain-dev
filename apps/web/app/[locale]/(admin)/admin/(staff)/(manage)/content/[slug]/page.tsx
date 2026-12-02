import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { I18nFields, ImageField } from "@/components/backoffice/Fields";
import { getPage } from "@/lib/cms/content";
import { isSiteSlug } from "@/lib/cms/types";
import { pick } from "@/lib/i18n/pick";
import { savePageAction } from "@/lib/admin/cms-actions";
import type { Locale } from "@/lib/i18n/config";

export default async function Page({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isSiteSlug(slug)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("cmsAdmin");
  const tb = await getTranslations("backoffice");
  const page = await getPage(slug);
  const title = pick(page.title, locale as Locale) || slug;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { href: "/admin/content", label: tb("nav.adminContent") }, { label: title }]}
        title={title}
        meta={<Link href={`/${slug}`} className="text-accent-deep underline-offset-4 hover:underline" target="_blank">{t("viewOnSite")} ↗</Link>}
      />
      <AdminForm action={savePageAction} submitLabel={t("save")} className="border border-gray-100 bg-paper p-5">
        <input type="hidden" name="slug" value={slug} />
        <I18nFields name="title" label={t("fields.title")} value={page.title} />
        <I18nFields name="summary" label={t("fields.summary")} value={page.summary} multiline rows={2} />
        <I18nFields name="body" label={t("fields.body")} value={page.body} multiline rows={8} />
        <p className="text-xs text-gray-500">{t("bodyHint")}</p>
        <ImageField name="hero" label={t("fields.hero")} current={page.hero_url} clearName="clearHero" clearLabel={t("clearImage")} />
      </AdminForm>
    </div>
  );
}
