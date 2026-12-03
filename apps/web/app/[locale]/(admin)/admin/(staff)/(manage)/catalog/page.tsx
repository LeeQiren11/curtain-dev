import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { CheckField, I18nFields, ImageField, TextField } from "@/components/backoffice/Fields";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { saveProductAction, saveSkuAction } from "@/lib/admin/cms-actions";
import type { Locale } from "@/lib/i18n/config";

type Sku = { id: string; sku_code: string; moq: number; lead_time_days: number | null; is_active: boolean; images: string[]; unit: string };
type Prod = { id: string; name: unknown; description: unknown; cover_url: string | null; status: string; category: string; factories: { code: string } | null; skus: Sku[] };

// 产品图册与价格：修改图片、名称、说明、上架状态；修改出厂价后售价按加价规则自动重算
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("cmsAdmin");
  const tb = await getTranslations("backoffice");
  const db = await createClient();
  const { data, error } = await db
    .from("products")
    .select("id, name, description, cover_url, status, category, factories(code), skus(id, sku_code, moq, lead_time_days, is_active, images, unit)")
    .order("created_at", { ascending: false })
    .limit(100);
  const products = (data ?? []) as unknown as Prod[];
  const skuIds = products.flatMap((p) => p.skus.map((s) => s.id));
  const [{ data: costs }, { data: prices }] = skuIds.length
    ? await Promise.all([
        db.from("sku_costs").select("sku_id, factory_price_cny").in("sku_id", skuIds),
        db.from("sku_prices").select("sku_id, sell_price_usd").in("sku_id", skuIds),
      ])
    : [{ data: [] }, { data: [] }];
  const cost = new Map((costs ?? []).map((c) => [c.sku_id, c.factory_price_cny]));
  const price = new Map((prices ?? []).map((p) => [p.sku_id, p.sell_price_usd]));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: tb("nav.adminCatalog") }]} title={tb("nav.adminCatalog")}
        meta={<>{t("catalog.intro")} <Link href="/admin/pricing" className="text-accent-deep underline-offset-4 hover:underline">{tb("nav.adminPricing")} →</Link></>} />
      {error && <p className="text-sm">■ {t("loadFailed")}</p>}
      {products.length === 0 && !error && <p className="text-sm text-gray-500">{t("catalog.empty")}</p>}
      <ul className="flex flex-col gap-4">
        {products.map((p) => (
          <li key={p.id} className="border border-gray-100 bg-paper">
            <details>
              <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 px-4 py-2">
                <span className="flex items-center gap-3">
                  {p.cover_url && (
                    // eslint-disable-next-line @next/next/no-img-element -- 后台缩略图
                    <img src={p.cover_url} alt="" className="h-10 w-10 object-cover" />
                  )}
                  <span className="text-sm">{pick(asI18n(p.name), l) || "—"}</span>
                  <span className="text-xs text-gray-500">{p.factories?.code} · {p.category}</span>
                </span>
                <span className="text-xs text-gray-500">{t(`catalog.status.${p.status}`)}</span>
              </summary>
              <div className="flex flex-col gap-6 border-t border-gray-100 p-4">
                <AdminForm action={saveProductAction} submitLabel={t("save")}>
                  <input type="hidden" name="id" value={p.id} />
                  <I18nFields name="name" label={t("catalog.name")} value={asI18n(p.name)} />
                  <I18nFields name="description" label={t("catalog.description")} value={asI18n(p.description)} multiline rows={3} />
                  <div className="grid gap-3 tablet:grid-cols-2">
                    <ImageField name="cover" label={t("catalog.cover")} current={p.cover_url} />
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-gray-700">{t("catalog.statusLabel")}</span>
                      <select name="status" defaultValue={p.status} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2">
                        {["draft", "pending_review", "published", "hidden"].map((s) => <option key={s} value={s}>{t(`catalog.status.${s}`)}</option>)}
                      </select>
                    </label>
                  </div>
                </AdminForm>
                {p.skus.map((s) => (
                  <AdminForm key={s.id} action={saveSkuAction} submitLabel={t("catalog.saveSku")} className="border-t border-gray-100 pt-4">
                    <input type="hidden" name="id" value={s.id} />
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-sm">{s.sku_code}</span>
                      <span className="text-xs text-gray-500">{t("catalog.sellPrice")}: <span className="tabular-nums text-ink">{price.has(s.id) ? `${Number(price.get(s.id)).toFixed(2)} USD / ${s.unit}` : "—"}</span></span>
                    </div>
                    <div className="grid gap-3 tablet:grid-cols-3">
                      <TextField name="factory_price_cny" label={t("catalog.factoryPrice")} value={cost.get(s.id) ?? ""} type="number" step="0.01" />
                      <TextField name="moq" label={t("catalog.moq")} value={s.moq} type="number" step="0.01" />
                      <TextField name="lead_time_days" label={t("catalog.leadTime")} value={s.lead_time_days ?? ""} type="number" />
                    </div>
                    {s.images.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {s.images.slice(0, 6).map((src) => (
                          // eslint-disable-next-line @next/next/no-img-element -- 后台缩略图
                          <img key={src} src={src} alt="" className="h-14 w-14 object-cover" />
                        ))}
                      </div>
                    )}
                    <ImageField name="image" label={t("catalog.addImage")} />
                    <CheckField name="is_active" label={t("fields.active")} checked={s.is_active} />
                  </AdminForm>
                ))}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
