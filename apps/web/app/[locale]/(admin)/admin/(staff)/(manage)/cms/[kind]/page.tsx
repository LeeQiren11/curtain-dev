import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { CheckField, I18nFields, ImageField, TextField } from "@/components/backoffice/Fields";
import { getItemsForAdmin } from "@/lib/cms/content";
import { CMS_META_FIELDS, isCmsKind, type CmsItem, type CmsKind } from "@/lib/cms/types";
import { pick } from "@/lib/i18n/pick";
import { deleteItemAction, saveItemAction } from "@/lib/admin/cms-actions";
import type { Locale } from "@/lib/i18n/config";

async function ItemFields({ kind, item }: { kind: CmsKind; item?: CmsItem }) {
  const t = await getTranslations("cmsAdmin");
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      {item && <input type="hidden" name="id" value={item.id} />}
      <I18nFields name="title" label={t("fields.title")} value={item?.title} />
      {(kind === "banner" || kind === "exhibition" || kind === "showroom" || kind === "support") && (
        <I18nFields name="subtitle" label={t("fields.subtitle")} value={item?.subtitle} />
      )}
      {kind !== "banner" && kind !== "partner" && (
        <I18nFields name="body" label={kind === "office" || kind === "showroom" ? t("fields.address") : t("fields.body")} value={item?.body} multiline rows={3} />
      )}
      <div className="grid gap-3 tablet:grid-cols-3">
        {CMS_META_FIELDS[kind].map((k) => (
          <TextField key={k} name={`meta.${k}`} label={t(`meta.${k}`)} value={item?.meta[k]} hint={k === "tone" ? t("toneHint") : k === "country_code" ? "VN / MY / ID / TH" : undefined} />
        ))}
        <TextField name="link_url" label={t("fields.link")} value={item?.link_url} hint={t("linkHint")} />
        <TextField name="sort" label={t("fields.sort")} value={item?.sort ?? 0} type="number" />
      </div>
      <ImageField name="image" label={kind === "partner" ? t("fields.logo") : t("fields.image")} current={item?.image_url} clearName="clearImage" clearLabel={t("clearImage")} />
      {kind === "partner" && <p className="text-xs text-gray-500">■ {t("partnerNotice")}</p>}
      <CheckField name="is_active" label={t("fields.active")} checked={item ? item.is_active : true} />
    </>
  );
}

// 条目管理：轮播图、海外办公室、展会、展厅、图册、合作酒店 logo、客服说明
export default async function Page({ params }: { params: Promise<{ locale: string; kind: string }> }) {
  const { locale, kind } = await params;
  if (!isCmsKind(kind)) notFound();
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("cmsAdmin");
  const tb = await getTranslations("backoffice");
  const { items, error } = await getItemsForAdmin(kind);
  const title = t(`kinds.${kind}.title`);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { href: "/admin/content", label: tb("nav.adminContent") }, { label: title }]}
        title={title} meta={t(`kinds.${kind}.desc`)} />
      {error && <p className="text-sm">■ {t("loadFailed")}</p>}
      <ul className="flex flex-col gap-3">
        {items.map((it) => (
          <li key={it.id} className="border border-gray-100 bg-paper">
            <details>
              <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 px-4 py-2">
                <span className="flex items-center gap-3">
                  {it.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element -- 后台缩略图
                    <img src={it.image_url} alt="" className="h-10 w-14 object-cover" />
                  )}
                  <span className="text-sm">{pick(it.title, l) || "—"}</span>
                </span>
                <span className="text-xs text-gray-500">{it.is_active ? `● ${t("active")}` : `○ ${t("inactive")}`} · #{it.sort}</span>
              </summary>
              <div className="flex flex-col gap-4 border-t border-gray-100 p-4">
                <AdminForm action={saveItemAction} submitLabel={t("save")}>
                  <ItemFields kind={kind} item={it} />
                </AdminForm>
                <AdminForm action={deleteItemAction} submitLabel={t("delete")} danger confirmText={t("confirmDelete")}>
                  <input type="hidden" name="id" value={it.id} />
                </AdminForm>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <section className="flex flex-col gap-3 border border-dashed border-gray-300 bg-paper p-5">
        <h2 className="text-base font-medium">{t("addNew")}</h2>
        <AdminForm action={saveItemAction} submitLabel={t("create")}>
          <ItemFields kind={kind} />
        </AdminForm>
      </section>
    </div>
  );
}
