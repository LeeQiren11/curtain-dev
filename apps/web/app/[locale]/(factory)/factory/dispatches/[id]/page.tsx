import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { TextField } from "@/components/backoffice/Fields";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { asI18n, pick } from "@/lib/i18n/pick";
import { formatDate, formatNumber } from "@/lib/i18n/format";
import { dispatchTone } from "@/lib/order/tone";
import { uuidLike } from "@/lib/validation/order";
import { BUCKETS, SIGNED_URL_TTL_SECONDS } from "@/lib/storage/buckets";
import { factoryPhotosAction, factoryShipAction, factoryStepAction } from "@/lib/ops/actions";
import type { Locale } from "@/lib/i18n/config";

type Sub = {
  id: string; ref_no: string; status: string; due_date: string | null; created_at: string; warehouse_id: string;
  expected_arrival_date: string | null; domestic_carrier: string | null; domestic_tracking_no: string | null; shipping_photos: string[];
};
type Item = { id: string; qty: number; skus: { sku_code: string; color: unknown; unit: string | null; width_cm: number | null } | null };

const FLOW = ["dispatched", "accepted", "in_production", "shipped_to_warehouse", "received"] as const;

// 工厂备货单详情（T12、11.2）：只含备货单号、SKU、数量、交期与发往的平台仓库，没有客户信息和售价（1.1）。
// 动作：接单 → 开始生产 → 填写国内物流（承运商、运单号、预计到仓日期）发往仓库，可上传发货照片。
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  if (!uuidLike.safeParse(id).success) notFound();
  const t = await getTranslations("dispatch");
  const ts = await getTranslations("subOrder");
  const tb = await getTranslations("backoffice");
  const tf = await getTranslations("factory");

  const db = await createClient();
  const { data, error } = await db
    .from("sub_orders")
    .select("id, ref_no, status, due_date, created_at, warehouse_id, expected_arrival_date, domestic_carrier, domestic_tracking_no, shipping_photos")
    .eq("id", id)
    .maybeSingle();
  if (error) return <EmptyState title={tf("loadFailed")} />;
  if (!data) notFound(); // RLS：别厂的备货单读不到，与“不存在”同样处理
  const sub = data as unknown as Sub;

  const { data: itemRows } = await db
    .from("sub_order_items")
    .select("id, qty, skus(sku_code, color, unit, width_cm)")
    .eq("sub_order_id", id);
  const items = (itemRows ?? []) as unknown as Item[];

  // 工厂需要知道发往哪个平台仓库（地址不是客户信息）；仓库表对工厂不开放，这里只取名称与地址
  let warehouse: { name: string; address: string; contact: string | null } | null = null;
  let photos: string[] = [];
  let qcNote: string | null = null;
  try {
    const admin = createAdminClient();
    if (sub.status === "qc_failed") {
      // 质检意见（只取结论与备注，不含客户信息）
      const { data: rc } = await admin.from("warehouse_receipts").select("note").eq("sub_order_id", sub.id).eq("qc_result", "fail").order("received_at", { ascending: false }).limit(1).maybeSingle();
      qcNote = rc?.note ?? null;
    }
    const { data: wh } = await admin.from("warehouses").select("name, address, contact").eq("id", sub.warehouse_id).maybeSingle();
    warehouse = wh;
    if (sub.shipping_photos.length) {
      const { data: signed } = await admin.storage.from(BUCKETS.shippingPhotos.id).createSignedUrls(sub.shipping_photos, SIGNED_URL_TTL_SECONDS);
      photos = (signed ?? []).map((s) => s.signedUrl).filter((u): u is string => Boolean(u));
    }
  } catch {
    /* 未配置服务端密钥时只是不显示仓库地址与照片 */
  }
  const step = FLOW.indexOf(sub.status as (typeof FLOW)[number]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { href: "/factory/dispatches", label: tf("dispatchesTitle") }, { label: sub.ref_no }]}
        title={<span className="flex flex-wrap items-center gap-3">{sub.ref_no} <Badge tone={dispatchTone(sub.status)}>{ts(`status.${sub.status}`)}</Badge></span>}
        meta={t("privacyNote")}
      />

      {/* 进度：点 + 线 */}
      <ol className="flex flex-wrap gap-x-2 gap-y-2 text-xs">
        {FLOW.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 ${i <= step ? "text-ink" : "text-gray-500"}`}>
            <span aria-hidden>{i < step ? "●" : i === step ? "◐" : "○"}</span>{ts(`status.${s}`)}
            {i < FLOW.length - 1 && <span aria-hidden className="h-px w-6 bg-gray-300" />}
          </li>
        ))}
      </ol>

      <dl className="grid gap-4 text-sm tablet:grid-cols-3">
        <div className="flex flex-col gap-1"><dt className="text-gray-500">{t("dueDate")}</dt><dd>{sub.due_date ? formatDate(sub.due_date, l) : "—"}</dd></div>
        <div className="flex flex-col gap-1"><dt className="text-gray-500">{t("createdAt")}</dt><dd>{formatDate(sub.created_at, l)}</dd></div>
        <div className="flex flex-col gap-1"><dt className="text-gray-500">{t("shipTo")}</dt>
          <dd>{warehouse ? <>{warehouse.name}<br /><span className="text-gray-700">{warehouse.address}</span>{warehouse.contact && <><br />{warehouse.contact}</>}</> : "—"}</dd></div>
        {sub.domestic_carrier && <div className="flex flex-col gap-1"><dt className="text-gray-500">{t("carrier")}</dt><dd>{sub.domestic_carrier}</dd></div>}
        {sub.domestic_tracking_no && <div className="flex flex-col gap-1"><dt className="text-gray-500">{t("trackingNo")}</dt><dd className="tabular-nums">{sub.domestic_tracking_no}</dd></div>}
        {sub.expected_arrival_date && <div className="flex flex-col gap-1"><dt className="text-gray-500">{t("expectedArrival")}</dt><dd>{formatDate(sub.expected_arrival_date, l)}</dd></div>}
      </dl>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">{t("items")}</h2>
        <table className="w-full border border-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr><th className="p-3 font-normal">SKU</th><th className="p-3 font-normal">{t("color")}</th><th className="p-3 text-right font-normal">{t("qty")}</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.map((it) => (
              <tr key={it.id}>
                <td className="p-3">{it.skus?.sku_code ?? "—"}{it.skus?.width_cm ? <span className="text-xs text-gray-500"> · {it.skus.width_cm} cm</span> : null}</td>
                <td className="p-3">{pick(asI18n(it.skus?.color), l) || "—"}</td>
                <td className="p-3 text-right tabular-nums">{formatNumber(it.qty, l, 2)} {it.skus?.unit ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {sub.status === "dispatched" && (
        <AdminForm action={factoryStepAction} submitLabel={t("accept")}>
          <input type="hidden" name="subOrderId" value={sub.id} />
          <input type="hidden" name="step" value="accept" />
          <p className="text-sm text-gray-700">{t("acceptHint")}</p>
        </AdminForm>
      )}
      {sub.status === "qc_failed" && (
        <section className="flex flex-col gap-3 border border-ink bg-paper p-4">
          <h2 className="text-lg font-medium">{t("qcFailedTitle")}</h2>
          {qcNote && <p className="text-sm text-gray-700">{t("qcNote")}：{qcNote}</p>}
          <AdminForm action={factoryStepAction} submitLabel={t("rework")} confirmText={t("reworkConfirm")}>
            <input type="hidden" name="subOrderId" value={sub.id} />
            <input type="hidden" name="step" value="rework" />
            <p className="text-sm text-gray-700">{t("reworkHint")}</p>
          </AdminForm>
        </section>
      )}
      {sub.status === "accepted" && (
        <AdminForm action={factoryStepAction} submitLabel={t("start")}>
          <input type="hidden" name="subOrderId" value={sub.id} />
          <input type="hidden" name="step" value="start" />
        </AdminForm>
      )}
      {sub.status === "in_production" && (
        <section className="flex flex-col gap-3 border border-gray-100 bg-paper p-4">
          <h2 className="text-lg font-medium">{t("shipTitle")}</h2>
          <AdminForm action={factoryShipAction} submitLabel={t("shipConfirm")} confirmText={t("shipConfirmText")}>
            <input type="hidden" name="subOrderId" value={sub.id} />
            <div className="grid gap-3 tablet:grid-cols-3">
              <TextField name="carrier" label={t("carrier")} required />
              <TextField name="trackingNo" label={t("trackingNo")} required />
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-gray-700">{t("expectedArrival")}</span>
                <input type="date" name="expectedArrival" min={today} required className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-700">{t("photos")}</span>
              <input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" className="text-sm" />
            </label>
          </AdminForm>
        </section>
      )}
      {sub.status === "shipped_to_warehouse" && (
        <AdminForm action={factoryPhotosAction} submitLabel={t("addPhotos")}>
          <input type="hidden" name="subOrderId" value={sub.id} />
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">{t("photos")}</span>
            <input type="file" name="photos" multiple required accept="image/jpeg,image/png,image/webp" className="text-sm" />
          </label>
        </AdminForm>
      )}

      {photos.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{t("photosTitle")}</h2>
          <ul className="flex flex-wrap gap-2">
            {photos.map((u) => (
              <li key={u}>
                <a href={u} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 私有桶签名链接 */}
                  <img src={u} alt="" className="h-24 w-24 border border-gray-100 object-cover" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
