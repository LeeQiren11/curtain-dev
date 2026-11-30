import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { Card } from "@/components/ui/Card";
import { localeAlternates } from "@/lib/seo/alternates";
import type { Locale } from "@/lib/i18n/config";

// canonical 与 hreflang（A7）
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: localeAlternates(locale) };
}

// 首页 — 任务 T07：接入 v_public_factories 图册与品类入口
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const tc = await getTranslations("category");

  const db = isSupabaseConfigured() ? await createClient() : null;
  const factories = db
    ? (await db.from("v_public_factories").select("id, code, name, intro, cover_url").limit(8)).data
    : null;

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

      {factories && factories.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("browseFactories")}</h2>
            <Link href="/factories" className="text-sm text-gray-700">→</Link>
          </div>
          <div className="grid grid-cols-2 gap-4 tablet:grid-cols-3 desktop:grid-cols-4">
            {factories.map((f) => (
              <Link key={f.id} href={`/factories/${f.code}`}>
                <Card image={f.cover_url} title={pick(asI18n(f.name), l)} meta={f.code} />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
