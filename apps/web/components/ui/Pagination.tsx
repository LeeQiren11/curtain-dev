import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";

/**
 * 分页（点）：服务端分页，通过 ?page= 传递。工厂端要求分页、少图（第 3 章提醒）。
 */
export function Pagination({ page, total, hrefFor }: { page: number; total: number; hrefFor: (p: number) => string }) {
  const t = useTranslations("common");
  if (total <= 1) return null;
  return (
    <nav className="flex items-center justify-between gap-4 py-4 text-sm" aria-label="pagination">
      {page > 1 ? <Link href={hrefFor(page - 1)} className="min-h-touch inline-flex items-center">← {t("previous")}</Link> : <span />}
      <span className="tabular-nums text-gray-700">{t("pageOf", { page, total })}</span>
      {page < total ? <Link href={hrefFor(page + 1)} className="min-h-touch inline-flex items-center">{t("next")} →</Link> : <span />}
    </nav>
  );
}
