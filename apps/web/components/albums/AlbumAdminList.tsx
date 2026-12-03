import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { Badge } from "@/components/ui/Badge";
import { asI18n, pick } from "@/lib/i18n/pick";
import { formatDate } from "@/lib/i18n/format";
import { deleteAlbumAction, reviewAlbumAction } from "@/lib/albums/actions";
import type { Locale } from "@/lib/i18n/config";

export type AlbumRow = {
  id: string;
  title: unknown;
  category: string;
  source: string;
  status: string;
  review_note: string | null;
  cover_url: string | null;
  pages: string[];
  pdf_url: string | null;
  created_at: string;
  factories?: { code: string } | null;
};

const TONE: Record<string, "done" | "active" | "todo" | "alert"> = {
  pending_review: "active",
  published: "done",
  rejected: "alert",
  archived: "todo",
};

/** 后台图册列表：工厂看本厂（可删未发布的），管理员看全部（审核、驳回、下架） */
export async function AlbumAdminList({ rows, locale, mode }: { rows: AlbumRow[]; locale: Locale; mode: "factory" | "admin" }) {
  const t = await getTranslations("albums");
  const tc = await getTranslations("category");
  if (rows.length === 0) return <p className="text-sm text-gray-500">{t("empty")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-gray-100 border border-gray-100 bg-paper">
      {rows.map((a) => (
        <li key={a.id} className="flex flex-col gap-3 p-4 tablet:flex-row tablet:items-start">
          <div className="h-28 w-20 shrink-0 bg-sand">
            {a.cover_url && (
              // eslint-disable-next-line @next/next/no-img-element -- 后台缩略图
              <img src={a.cover_url} alt="" className="h-full w-full object-cover" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{pick(asI18n(a.title), locale) || "—"}</span>
              <Badge tone={TONE[a.status] ?? "todo"}>{t(`status.${a.status}`)}</Badge>
            </div>
            <span className="text-xs text-gray-500">
              {[a.factories?.code ?? (mode === "admin" ? t("platform") : null),
                a.category === "other" ? t("categoryOther") : tc(a.category as "curtain"),
                a.source === "pdf" ? "PDF" : t("modes.images"),
                t("pages", { n: a.pages.length }),
                formatDate(a.created_at, locale)].filter(Boolean).join(" · ")}
            </span>
            {a.review_note && <span className="text-xs">{t("reviewNote")}: {a.review_note}</span>}
            <div className="flex flex-wrap gap-3 text-xs">
              {a.status === "published" && <Link href={`/albums/${a.id}`} className="underline">{t("view")}</Link>}
              {a.pdf_url && <a href={a.pdf_url} target="_blank" rel="noopener noreferrer" className="underline">{t("downloadPdf")}</a>}
              <a href={a.pages[0]} target="_blank" rel="noopener noreferrer" className="underline">{t("previewFirst")}</a>
            </div>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {mode === "factory" && a.status !== "published" && (
              <AdminForm action={deleteAlbumAction} submitLabel={t("delete")} danger confirmText={t("deleteConfirm")}>
                <input type="hidden" name="id" value={a.id} />
              </AdminForm>
            )}
            {mode === "admin" && a.status !== "published" && (
              <AdminForm action={reviewAlbumAction} submitLabel={t("publish")}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="decision" value="publish" />
              </AdminForm>
            )}
            {mode === "admin" && a.status === "pending_review" && (
              <AdminForm action={reviewAlbumAction} submitLabel={t("reject")} danger>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="decision" value="reject" />
                <input name="note" required maxLength={500} placeholder={t("rejectReason")}
                  className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
              </AdminForm>
            )}
            {mode === "admin" && a.status === "published" && (
              <AdminForm action={reviewAlbumAction} submitLabel={t("archive")} danger confirmText={t("archiveConfirm")}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="decision" value="archive" />
              </AdminForm>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
