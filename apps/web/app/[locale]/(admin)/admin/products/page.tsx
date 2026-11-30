import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { listAdminCatalog, type AdminSku } from "@/lib/sites-backend/catalog-admin";
import { LOCALES } from "@/lib/i18n/config";
import { saveCatalogProduct } from "./actions";

export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ result?: string; sku?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sites = await currentSitesAccount();
  if (sites.status !== "signed-in" || sites.account.role !== "admin") return null;
  const [t, common, category, { factories, skus }, query] = await Promise.all([
    getTranslations("catalogAdmin"), getTranslations("common"), getTranslations("category"),
    listAdminCatalog(sites.db, sites.account.userId), searchParams,
  ]);
  const action = saveCatalogProduct.bind(null, locale);
  const input = "w-full rounded border px-2 py-2";
  const button = "w-fit bg-ink px-4 py-2 text-paper";
  function names(row?: AdminSku) {
    const values = row ? JSON.parse(row.name) as Record<string, string> : {};
    return LOCALES.map((lang) => (
      <label key={lang}>{t("name", { lang })}<input className={input} name={lang} defaultValue={values[lang]} required={lang === "en"} maxLength={128} /></label>
    ));
  }
  function skuForm(row?: AdminSku, productId = "") {
    return (
      <form action={action} className="grid gap-3 tablet:grid-cols-2">
        <input type="hidden" name="operation" value="sku" />
        <input type="hidden" name="sku" value={row?.id ?? ""} />
        <input type="hidden" name="productId" value={productId} />
        {!productId && <>
        {names(row)}
        <label>{t("factory")}<select className={input} name="factory" defaultValue={row?.factory_id} required>
          {factories.map((factory) => <option key={factory.id} value={factory.id}>{factory.code}</option>)}
        </select></label>
        <label>{t("category")}<select className={input} name="category" defaultValue={row?.category}>
          {["curtain","sheer","sofa"].map((key) => <option key={key} value={key}>{category(key)}</option>)}
        </select></label>
        </>}
        <label>{t("code")}<input className={input} name="code" defaultValue={row?.sku_code} required maxLength={128} /></label>
        <label>{t("moq")}<input className={input} name="moq" type="number" min="1" defaultValue={row?.moq ?? 1} required /></label>
        <label>{t("unit")}<select className={input} name="unit" defaultValue={row?.unit}>
          {["meter","piece","roll"].map((unit) => <option key={unit} value={unit}>{t(unit)}</option>)}
        </select></label>
        <label>{t("visibility")}<select className={input} name="published" defaultValue={String(row?.published ?? 0)}>
          <option value="0">{t("draft")}</option><option value="1">{t("published")}</option>
        </select></label>
        <button className={button}>{t("save")}</button>
      </form>
    );
  }

  const selected = skus.find((sku) => sku.id === query.sku);
  const ordered = selected ? [selected, ...skus.filter((sku) => sku.id !== selected.id)] : skus;

  return (
    <section className="space-y-6">
      <Link href="/workspace" className="underline">{common("back")}</Link>
      <h1 className="text-xl font-medium">{t("title")}</h1>
      {query.result === "saved" && <p role="status">{t("saved")}</p>}
      {query.result === "invalid" && <p role="alert">{t("invalid")}</p>}
      <details className="space-y-3 border p-4" open={!factories.length}>
        <summary>{t("newFactory")}</summary>
        <form action={action} className="grid gap-3 tablet:grid-cols-2">
          <input type="hidden" name="operation" value="factory" />
          <label>{t("factoryCode")}<input className={input} name="code" required maxLength={128} /></label>
          {names()}
          <button className={button}>{t("save")}</button>
        </form>
      </details>
      {factories.length > 0 && <details className="space-y-3 border p-4" open={!skus.length}>
        <summary>{t("newProduct")}</summary>
        <p className="py-2 text-sm">{t("uploadAfterSave")}</p>
        {skuForm()}
      </details>}
      {ordered.map((row) => (
        <article key={row.id} id={row.id === selected?.id ? "catalog-uploads" : undefined} className="space-y-4 border p-4">
          <h2 className="font-medium">{row.sku_code} · {t(row.published ? "published" : "draft")}</h2>
          <div className="grid gap-4 tablet:grid-cols-2">
            {[
              { label: "imageUpload", accept: "image/jpeg,image/png,image/webp" },
              { label: "pdfUpload", accept: "application/pdf" },
            ].map(({ label, accept }) => (
              <form key={label} action="/api/sites/catalog-media" method="post" encType="multipart/form-data" className="grid gap-2">
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="sku" value={row.id} />
                <label>{t(label)}
                  <input className={input} type="file" name="file" accept={accept} required />
                </label>
                <button className={button}>{t("upload")}</button>
              </form>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {(JSON.parse(row.images) as string[]).map((src, index) => (
              // eslint-disable-next-line @next/next/no-img-element -- existing catalog asset URLs
              <img key={index} src={src} alt="" className="h-20 w-20 object-cover" loading="lazy" />
            ))}
          </div>
          {row.catalog_key && <a className="underline" href={`/api/sites/catalog-media/${row.catalog_key}`}>{t("pdf")}</a>}
          {row.published === 1 && <Link className="block underline" href={`/products/${row.id}`}>{t("view")}</Link>}
          {ordered.find((sku) => sku.product_id === row.product_id)?.id === row.id && (
            <details className="space-y-3"><summary>{t("addSku")}</summary>{skuForm(undefined, row.product_id)}</details>
          )}
          <details className="space-y-3">
            <summary>{t("editProduct")}</summary>
            {skuForm(row)}
          </details>
        </article>
      ))}
    </section>
  );
}
