import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { asI18n, pick } from "@/lib/i18n/pick";
import type { Locale } from "@/lib/i18n/config";

export type PublicAlbum = {
  id: string | null;
  title: unknown;
  cover_url: string | null;
  page_count: number | null;
  factory_code: string | null;
  source: string | null;
  category: string | null;
};

/** 前台电子图册卡片：封面 + 标题 + 页数，点开进入翻页阅读 */
export async function AlbumCards({ albums, locale }: { albums: PublicAlbum[]; locale: Locale }) {
  const t = await getTranslations("albums");
  if (albums.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-4 tablet:grid-cols-3 desktop:grid-cols-4">
      {albums.map((a) => (
        <li key={a.id}>
          <Link href={`/albums/${a.id}`} className="group flex flex-col gap-2">
            <div className="relative aspect-[3/4] overflow-hidden bg-sand shadow-[6px_6px_0_-1px_rgba(0,0,0,0.06)]">
              {a.cover_url && (
                // eslint-disable-next-line @next/next/no-img-element -- 封面为存储桶公开图片
                <img src={a.cover_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
              )}
              <span className="absolute bottom-2 left-2 bg-ink/80 px-2 py-0.5 text-xs text-paper">
                {a.source === "pdf" ? "PDF · " : ""}{t("pages", { n: a.page_count ?? 0 })}
              </span>
            </div>
            <span className="text-sm font-medium group-hover:underline">{pick(asI18n(a.title), locale) || "—"}</span>
            {a.factory_code && <span className="text-xs text-gray-500">{a.factory_code}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
