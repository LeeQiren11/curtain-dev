import { getTranslations } from "next-intl/server";
import { paragraphs } from "@/lib/cms/content";
import { pick } from "@/lib/i18n/pick";
import type { CmsItem } from "@/lib/cms/types";
import type { Locale } from "@/lib/i18n/config";
import { FabricArt, type FabricTone } from "./FabricArt";

/** 正文：按空行分段，首段放大 */
export function Prose({ text }: { text: string }) {
  const ps = paragraphs(text);
  if (ps.length === 0) return null;
  return (
    <div className="flex max-w-3xl flex-col gap-5 text-base text-gray-700">
      {ps.map((p, i) => (
        <p key={i} className={i === 0 ? "font-display text-lg leading-relaxed text-ink" : "whitespace-pre-line"}>{p}</p>
      ))}
    </div>
  );
}

const META_ORDER = ["country_code", "city", "date", "booth", "phone", "email", "hours"] as const;

/** 展会、展厅、办公室等条目卡片 */
export async function ItemCards({ items, locale, tones }: { items: CmsItem[]; locale: Locale; tones: FabricTone[] }) {
  const t = await getTranslations("site");
  if (items.length === 0) {
    return <p className="text-sm text-gray-500">{t("emptyItems")}</p>;
  }
  return (
    <ul className="grid gap-6 tablet:grid-cols-2">
      {items.map((it, i) => (
        <li key={it.id} className="flex flex-col border border-gray-100 bg-paper">
          <div className="aspect-[16/9] overflow-hidden bg-gray-100">
            {it.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element -- 后台上传图片
              <img src={it.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <FabricArt id={`card-${it.kind}-${i}`} tone={tones[i % tones.length] ?? "ivory"} folds={10} className="h-full w-full" />
            )}
          </div>
          <div className="flex flex-1 flex-col gap-3 p-6">
            <h3 className="font-display text-lg">{pick(it.title, locale)}</h3>
            {pick(it.subtitle, locale) && <p className="text-sm text-accent-deep">{pick(it.subtitle, locale)}</p>}
            {pick(it.body, locale) && <p className="whitespace-pre-line text-sm text-gray-700">{pick(it.body, locale)}</p>}
            <dl className="mt-auto grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-gray-100 pt-3 text-sm">
              {META_ORDER.filter((k) => it.meta[k]).map((k) => (
                <div key={k} className="contents">
                  <dt className="text-gray-500">{t(`meta.${k}`)}</dt>
                  <dd className="tabular-nums">{k === "country_code" ? t(`countries.${it.meta[k]}`) : it.meta[k]}</dd>
                </div>
              ))}
            </dl>
            {(it.meta.map_url || it.link_url) && (
              <a href={it.meta.map_url || it.link_url || "#"} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-touch items-center text-sm text-accent-deep underline-offset-4 hover:underline">
                {it.meta.map_url ? t("openMap") : t("learnMore")} →
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
