import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { FabricArt, type FabricTone } from "./FabricArt";

export type Crumb = { href?: string; label: string };

/**
 * 面包屑 + 返回按钮。返回目标是上一级页面（面包屑倒数第二项），保证每个子页面都有明确的返回路径。
 */
export async function Breadcrumbs({ crumbs, light = false }: { crumbs: Crumb[]; light?: boolean }) {
  const t = await getTranslations("site");
  const parent = [...crumbs].reverse().find((c, i) => i > 0 && c.href);
  const muted = light ? "text-white/70 hover:text-white" : "text-gray-500 hover:text-ink";
  return (
    <div data-crumbs className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs no-print">
      {parent?.href && (
        <Link href={parent.href} className={`inline-flex min-h-touch items-center gap-1 ${light ? "text-white" : "text-ink"}`}>
          <span aria-hidden>←</span> {t("backTo", { page: parent.label })}
        </Link>
      )}
      <nav aria-label={t("breadcrumb")}>
        <ol className="flex flex-wrap items-center gap-1">
          {crumbs.map((c, i) => (
            <li key={i} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden className={light ? "text-white/40" : "text-gray-300"}>/</span>}
              {c.href && i < crumbs.length - 1 ? (
                <Link href={c.href} className={muted}>{c.label}</Link>
              ) : (
                <span aria-current={i === crumbs.length - 1 ? "page" : undefined} className={light ? "text-white" : "text-gray-700"}>{c.label}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}

/** 内容页顶部大图区：有上传图片用图片，否则用面料垂褶图形。 */
export async function PageHero({ crumbs, eyebrow, title, summary, image, tone = "charcoal", children }: {
  crumbs: Crumb[];
  eyebrow?: string;
  title: string;
  summary?: string;
  image?: string | null;
  tone?: FabricTone;
  children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-ink text-paper">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- 后台上传的页面头图
        <img src={image} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" />
      ) : (
        <FabricArt id={`page-hero-${tone}`} tone={tone} className="absolute inset-0 -z-10 h-full w-full" />
      )}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/70 via-black/45 to-black/10" />
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 pb-14 pt-6 tablet:pb-20">
        <Breadcrumbs crumbs={crumbs} light />
        <div className="mt-6 flex max-w-2xl flex-col gap-4 tablet:mt-12">
          {eyebrow && <span className="eyebrow !text-accent-soft">{eyebrow}</span>}
          <h1 className="font-display text-2xl font-medium tablet:text-3xl">{title}</h1>
          {summary && <p className="text-base text-white/85">{summary}</p>}
          {children}
        </div>
      </div>
    </section>
  );
}

/** 普通页面（订单、购物车、产品等）顶部：面包屑 + 返回 + 标题 */
export async function PageHeader({ crumbs, title, meta }: { crumbs: Crumb[]; title: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-gray-100 pb-5">
      <Breadcrumbs crumbs={crumbs} />
      <h1 className="font-display text-xl font-medium tablet:text-2xl">{title}</h1>
      {meta && <div className="text-sm text-gray-700">{meta}</div>}
    </div>
  );
}
