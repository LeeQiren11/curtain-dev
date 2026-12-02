import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { localeAlternates } from "@/lib/seo/alternates";
import { getItems, getPage } from "@/lib/cms/content";
import { HeroCarousel } from "@/components/site/HeroCarousel";
import { FabricArt, type FabricTone } from "@/components/site/FabricArt";
import type { Locale } from "@/lib/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: localeAlternates(locale) };
}

const COLLECTIONS: { key: string; tone: FabricTone }[] = [
  { key: "blackout", tone: "charcoal" },
  { key: "sheer", tone: "ivory" },
  { key: "velvet", tone: "champagne" },
  { key: "fr", tone: "navy" },
];

const STEPS = ["order", "review", "pay", "verify", "produce", "deliver"] as const;

/** 首页：轮播 → 品牌介绍 → 面料系列 → 合作工厂 → 一单到底流程 → 展会/展厅 → 项目图册 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const ts = await getTranslations("site");

  const db = isSupabaseConfigured() ? await createClient() : null;
  const [banners, about, exhibitions, showrooms, gallery, factoriesRes] = await Promise.all([
    getItems("banner"),
    getPage("about"),
    getItems("exhibition"),
    getItems("showroom"),
    getItems("gallery"),
    db ? db.from("v_public_factories").select("id, code, name, intro, cover_url").limit(4) : Promise.resolve(null),
  ]);
  const factories = factoriesRes?.data ?? [];

  return (
    <div className="flex flex-col">
      <HeroCarousel
        slides={banners.map((b) => ({
          id: b.id,
          title: pick(b.title, l),
          subtitle: pick(b.subtitle, l),
          href: b.link_url,
          image: b.image_url,
          tone: b.meta.tone,
        }))}
        labels={{ prev: ts("carousel.prev"), next: ts("carousel.next"), cta: ts("carousel.cta"), goTo: ts("carousel.goTo", { n: "{n}" }), region: ts("carousel.region") }}
      />

      {/* 品牌介绍 */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 py-20 desktop:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-5">
          <span className="eyebrow">{t("introEyebrow")}</span>
          <h1 className="font-display text-2xl font-medium leading-tight tablet:text-[44px]">{t("headline")}</h1>
          <p className="text-base text-gray-700">{pick(about.summary, l) || t("subline")}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/factories" className="inline-flex min-h-touch items-center bg-ink px-6 text-sm text-paper hover:bg-gray-700">{t("browseFactories")}</Link>
            <Link href="/about" className="inline-flex min-h-touch items-center border border-ink px-6 text-sm hover:bg-sand">{ts("nav.about")}</Link>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-px self-end bg-gray-100">
          {(["mills", "qc", "offices"] as const).map((k) => (
            <div key={k} className="flex flex-col gap-2 bg-paper p-3 tablet:p-5">
              <dt className="order-2 text-xs text-gray-700">{t(`stats.${k}.label`)}</dt>
              <dd className="font-display text-base text-accent-deep tablet:text-lg">{t(`stats.${k}.value`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* 面料系列 */}
      <section className="bg-sand py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex flex-col gap-2">
            <span className="eyebrow">{t("collectionsEyebrow")}</span>
            <h2 className="font-display text-xl tablet:text-2xl">{t("categories")}</h2>
          </div>
          <ul className="mt-10 grid grid-cols-2 gap-4 desktop:grid-cols-4">
            {COLLECTIONS.map((c) => (
              <li key={c.key}>
                <Link href="/factories" className="group block">
                  <div className="relative aspect-[3/4] overflow-hidden">
                    <FabricArt id={`col-${c.key}`} tone={c.tone} folds={9} className="h-full w-full transition duration-700 group-hover:scale-105" />
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg">{t(`collections.${c.key}.title`)}</h3>
                    <span aria-hidden className="text-accent-deep transition group-hover:translate-x-1">→</span>
                  </div>
                  <p className="text-sm text-gray-700">{t(`collections.${c.key}.desc`)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 合作工厂 */}
      {factories.length > 0 && (
        <section className="mx-auto w-full max-w-6xl px-4 py-20">
          <div className="flex items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <span className="eyebrow">{ts("nav.manufacturers")}</span>
              <h2 className="font-display text-xl tablet:text-2xl">{t("millsTitle")}</h2>
            </div>
            <Link href="/manufacturers" className="inline-flex min-h-touch items-center text-sm text-accent-deep">{ts("viewAll")} →</Link>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-6 desktop:grid-cols-4">
            {factories.map((f, i) => (
              <Link key={f.id ?? i} href={`/factories/${f.code}`} className="group flex flex-col gap-3">
                <div className="aspect-[4/5] overflow-hidden bg-gray-100">
                  {f.cover_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 厂家图册封面
                    <img src={f.cover_url} alt="" loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                  ) : (
                    <FabricArt id={`mill-${i}`} tone={(["taupe", "sage", "ivory", "charcoal"] as const)[i % 4]} folds={8} className="h-full w-full" />
                  )}
                </div>
                <div>
                  <h3 className="font-display text-lg">{pick(asI18n(f.name), l)}</h3>
                  <p className="text-xs tracking-widest text-gray-500">{f.code}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 一单到底 */}
      <section className="bg-ink py-20 text-paper">
        <div className="mx-auto max-w-6xl px-4">
          <span className="eyebrow !text-accent-soft">{t("flowEyebrow")}</span>
          <h2 className="mt-2 max-w-2xl font-display text-xl tablet:text-2xl">{t("flowTitle")}</h2>
          <p className="mt-3 max-w-2xl text-sm text-white/70">{t("flowDesc")}</p>
          <ol className="mt-12 grid gap-px bg-white/10 tablet:grid-cols-3 desktop:grid-cols-6">
            {STEPS.map((s, i) => (
              <li key={s} className="flex flex-col gap-3 bg-ink p-5">
                <span className="font-display text-2xl text-accent">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-base">{t(`flow.${s}.title`)}</span>
                <span className="text-xs text-white/60">{t(`flow.${s}.desc`)}</span>
              </li>
            ))}
          </ol>
          <p className="mt-6 font-mono text-xs tracking-widest text-accent-soft">{t("flowSample")}</p>
        </div>
      </section>

      {/* 展会与展厅 */}
      <section className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-20 tablet:grid-cols-2">
        {[
          { href: "/exhibitions", key: "exhibitions", items: exhibitions, tone: "champagne" as const },
          { href: "/showrooms", key: "showrooms", items: showrooms, tone: "sage" as const },
        ].map((b) => (
          <Link key={b.key} href={b.href} className="group relative isolate flex min-h-[320px] flex-col justify-end overflow-hidden p-8 text-paper">
            <FabricArt id={`teaser-${b.key}`} tone={b.tone} className="absolute inset-0 -z-10 h-full w-full transition duration-700 group-hover:scale-105" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 to-black/10" />
            <span className="eyebrow !text-accent-soft">{ts(`nav.${b.key}`)}</span>
            <h3 className="mt-2 font-display text-xl">{t(`${b.key}Teaser`)}</h3>
            <ul className="mt-3 flex flex-col gap-1 text-sm text-white/80">
              {b.items.slice(0, 3).map((it) => <li key={it.id}>· {pick(it.title, l)}</li>)}
            </ul>
            <span className="mt-4 text-sm">{ts("viewAll")} →</span>
          </Link>
        ))}
      </section>

      {/* 项目图册（后台“图册”上传后显示） */}
      {gallery.length > 0 && (
        <section className="mx-auto w-full max-w-6xl px-4 pb-8">
          <span className="eyebrow">{t("galleryEyebrow")}</span>
          <h2 className="mt-2 font-display text-xl tablet:text-2xl">{t("galleryTitle")}</h2>
          <ul className="mt-8 grid grid-cols-2 gap-4 desktop:grid-cols-4">
            {gallery.map((g) => (
              <li key={g.id} className="flex flex-col gap-2">
                <div className="aspect-square overflow-hidden bg-gray-100">
                  {g.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element -- 后台上传的项目图
                    <img src={g.image_url} alt={pick(g.title, l)} loading="lazy" className="h-full w-full object-cover" />
                  )}
                </div>
                <span className="text-sm">{pick(g.title, l)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
