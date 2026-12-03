import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { getPage } from "@/lib/cms/content";
import { asI18n, pick } from "@/lib/i18n/pick";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { PageHero } from "@/components/site/PageHero";
import { Prose } from "@/components/site/ContentBlocks";
import { FabricArt } from "@/components/site/FabricArt";
import type { Locale } from "@/lib/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const page = await getPage("manufacturers");
  return { title: pick(page.title, locale as Locale) };
}

// 厂家介绍：后台可编辑的介绍文字 + 公开厂家列表（只展示编号、简介、图册，不展示联系方式）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const ts = await getTranslations("site");
  const page = await getPage("manufacturers");
  const title = pick(page.title, l);
  const db = isSupabaseConfigured() ? await createClient() : null;
  const factories = db ? (await db.from("v_public_factories").select("id, code, name, intro, cover_url").limit(24)).data ?? [] : [];

  return (
    <>
      <PageHero crumbs={[{ href: "/", label: ts("nav.home") }, { href: "/about", label: ts("nav.aboutGroup") }, { label: title }]}
        eyebrow={ts("nav.aboutGroup")} title={title} summary={pick(page.summary, l)} image={page.hero_url} tone="taupe" />
      <section className="mx-auto max-w-6xl px-4 py-16">
        <Prose text={pick(page.body, l)} />
      </section>
      <section className="mx-auto max-w-6xl px-4">
        <div className="flex items-end justify-between gap-4 border-b border-gray-100 pb-4">
          <h2 className="font-display text-xl">{ts("millsList")}</h2>
          <Link href="/factories" className="inline-flex min-h-touch items-center text-sm text-accent-deep">{ts("nav.catalog")} →</Link>
        </div>
        {factories.length === 0 ? (
          <p className="py-8 text-sm text-gray-500">{ts("emptyItems")}</p>
        ) : (
          <ul className="mt-8 grid gap-6 tablet:grid-cols-2 desktop:grid-cols-3">
            {factories.map((f, i) => (
              <li key={f.id ?? i}>
                <Link href={`/factories/${f.code}`} className="group flex flex-col gap-3">
                  <div className="aspect-[4/3] overflow-hidden bg-gray-100">
                    {f.cover_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- 厂家封面
                      <img src={f.cover_url} alt="" loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                    ) : (
                      <FabricArt id={`mf-${i}`} tone={(["sage", "taupe", "ivory"] as const)[i % 3]} folds={9} className="h-full w-full" />
                    )}
                  </div>
                  <span className="text-xs tracking-widest text-gray-500">{f.code}</span>
                  <h3 className="font-display text-lg">{pick(asI18n(f.name), l)}</h3>
                  <p className="line-clamp-2 text-sm text-gray-700">{pick(asI18n(f.intro), l)}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
