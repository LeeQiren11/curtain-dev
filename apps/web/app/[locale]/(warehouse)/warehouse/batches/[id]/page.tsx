import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Section, TableWrap, inputCls } from "@/components/ops/ui";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/auth/session";
import { formatDate, formatDateTime, formatNumber } from "@/lib/i18n/format";
import { uuidLike } from "@/lib/validation/order";
import { BUCKETS, SIGNED_URL_TTL_SECONDS } from "@/lib/storage/buckets";
import { BATCH_NEXT, BATCH_TONE, customsNodesFor } from "@/lib/ops/tones";
import {
  addCustomsDocAction, addToBatchAction, advanceBatchAction, bindGpsAction, customsEventAction, unbindGpsAction, updateBatchAction,
} from "@/lib/ops/actions";
import type { Locale } from "@/lib/i18n/config";

type Batch = { id: string; batch_no: string; mode: string; dest_country: string; status: string; container_no: string | null; bl_no: string | null; etd: string | null; eta: string | null; created_at: string };
type Parcel = { id: string; label_no: string; status: string; cartons: number | null; weight_kg: number | null; volume_cbm: number | null; order_no: string; recipient_code: string | null; tag_code: string | null };
type Pick = { sub_order_id: string; ref_no: string; order_no: string; recipient_code: string | null; sku_code: string; qty: number };
type Doc = { id: string; doc_type: string; doc_no: string | null; file_url: string | null; created_at: string };
type Ev = { node: string; occurred_at: string; note: string | null };

const FLOW = ["packing", "gps_attached", "export_customs", "in_transit", "dest_customs", "delivered"] as const;
const NODES = ["pending_export", "exported", "released", "dest_clearing", "cleared"] as const;

// 批次详情（T14、11.3、13.2、13.6）：包裹管理、录入 GPS 编号、报关节点、单证与装柜照片
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  if (!uuidLike.safeParse(id).success) notFound();
  const t = await getTranslations("batches");
  const tb = await getTranslations("backoffice");
  const tbs = await getTranslations("batch");
  const tp = await getTranslations("parcel");
  const tcu = await getTranslations("customs");
  const tc = await getTranslations("contact");
  const session = await getSession();
  const isWarehouse = session?.role === "warehouse";
  const db = await createClient();

  const { data, error } = await db.from("shipment_batches").select("id, batch_no, mode, dest_country, status, container_no, bl_no, etd, eta, created_at").eq("id", id).maybeSingle();
  if (error) return <EmptyState title={t("loadFailed")} />;
  if (!data) notFound();
  const batch = data as Batch;

  const [parcelsRes, picksRes, docsRes, evRes, tagsRes] = await Promise.all([
    db.from("v_warehouse_parcels").select("id, label_no, status, cartons, weight_kg, volume_cbm, order_no, recipient_code, tag_code").eq("batch_id", id).order("label_no"),
    batch.status === "packing"
      ? db.from("v_warehouse_pick").select("sub_order_id, ref_no, order_no, recipient_code, sku_code, qty").eq("sub_order_status", "ready_for_batch").eq("dest_country", batch.dest_country)
      : Promise.resolve({ data: [] as Pick[] }),
    db.from("customs_docs").select("id, doc_type, doc_no, file_url, created_at").eq("batch_id", id).order("created_at"),
    db.from("customs_events").select("node, occurred_at, note").eq("batch_id", id),
    db.from("gps_tags").select("tag_code").eq("status", "in_stock").order("tag_code").limit(200),
  ]);
  const parcels = (parcelsRes.data ?? []) as unknown as Parcel[];
  const pickMap = new Map<string, Pick & { lines: string[] }>();
  for (const p of (picksRes.data ?? []) as Pick[]) {
    const g = pickMap.get(p.sub_order_id) ?? { ...p, lines: [] };
    g.lines.push(`${p.sku_code} × ${formatNumber(Number(p.qty), l)}`);
    pickMap.set(p.sub_order_id, g);
  }
  const ready = [...pickMap.values()];
  const docs = (docsRes.data ?? []) as Doc[];
  const events = (evRes.data ?? []) as Ev[];
  const doneNodes = events.map((e) => e.node);
  const freeTags = (tagsRes.data ?? []).map((x) => x.tag_code);

  let docLinks = new Map<string, string>();
  const paths = docs.map((d) => d.file_url).filter((p): p is string => Boolean(p));
  if (paths.length) {
    try {
      const { data: signed } = await createAdminClient().storage.from(BUCKETS.customsDocs.id).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
      docLinks = new Map((signed ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path as string, s.signedUrl as string]));
    } catch { /* 无服务端密钥时不显示链接 */ }
  }

  const step = FLOW.indexOf(batch.status as (typeof FLOW)[number]);
  const next = BATCH_NEXT[batch.status];
  const nodes = customsNodesFor(batch.status, doneNodes);
  const canEdit = batch.status !== "delivered";
  const unbindable = batch.status === "packing" || batch.status === "gps_attached";
  const country = tc.has(`countries.${batch.dest_country}`) ? tc(`countries.${batch.dest_country}`) : batch.dest_country;
  const sum = (k: "cartons" | "weight_kg" | "volume_cbm") => parcels.reduce((a, p) => a + Number(p[k] ?? 0), 0);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { href: "/warehouse/batches", label: t("title") }, { label: batch.batch_no }]}
        title={<span className="flex flex-wrap items-center gap-3">{batch.batch_no} <Badge tone={BATCH_TONE[batch.status] ?? "todo"}>{tbs(`status.${batch.status}`)}</Badge></span>}
        meta={`${t(`modes.${batch.mode}`)} · ${country} · ${t("createdAt")} ${formatDate(batch.created_at, l)}`}
      />

      <ol className="flex flex-wrap gap-x-2 gap-y-2 text-xs">
        {FLOW.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 ${i <= step ? "text-ink" : "text-gray-500"}`}>
            <span aria-hidden>{i < step ? "●" : i === step ? "◐" : "○"}</span>{tbs(`status.${s}`)}
            {i < FLOW.length - 1 && <span aria-hidden className="h-px w-6 bg-gray-300" />}
          </li>
        ))}
      </ol>

      {/* 下一步 */}
      {next && (
        <div className="flex flex-col gap-2 border border-gray-100 bg-sand p-4 text-sm">
          <span>{t(`nextHint.${batch.status}`)}</span>
          <AdminForm action={advanceBatchAction} submitLabel={t("advanceTo", { status: tbs(`status.${next}`) })} confirmText={t("advanceConfirm")}>
            <input type="hidden" name="batchId" value={batch.id} />
            <input type="hidden" name="to" value={next} />
          </AdminForm>
        </div>
      )}
      {batch.status === "packing" && <p className="border border-gray-100 bg-sand p-4 text-sm">{t("nextHint.packing")}</p>}

      <Section title={t("infoTitle")}>
        {canEdit ? (
          <AdminForm action={updateBatchAction} submitLabel={t("save")}>
            <input type="hidden" name="batchId" value={batch.id} />
            <div className="grid gap-3 tablet:grid-cols-4">
              <Field label={t("containerNo")}><input name="containerNo" defaultValue={batch.container_no ?? ""} maxLength={50} className={inputCls} /></Field>
              <Field label={t("blNo")}><input name="blNo" defaultValue={batch.bl_no ?? ""} maxLength={50} className={inputCls} /></Field>
              <Field label="ETD"><input type="date" name="etd" defaultValue={batch.etd ?? ""} className={inputCls} /></Field>
              <Field label="ETA"><input type="date" name="eta" defaultValue={batch.eta ?? ""} className={inputCls} /></Field>
            </div>
          </AdminForm>
        ) : (
          <p className="text-sm">{batch.container_no ?? "—"} · {batch.bl_no ?? "—"} · ETD {batch.etd ? formatDate(batch.etd, l) : "—"} · ETA {batch.eta ? formatDate(batch.eta, l) : "—"}</p>
        )}
      </Section>

      {batch.status === "packing" && (
        <Section title={t("addTitle")} aside={t("addHint", { country })}>
          {ready.length === 0 ? <p className="text-sm text-gray-500">{t("noReadyForCountry")}</p> : (
            <AdminForm action={addToBatchAction} submitLabel={t("addSelected")}>
              <input type="hidden" name="batchId" value={batch.id} />
              <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200 bg-paper">
                {ready.map((p) => (
                  <li key={p.sub_order_id}>
                    <label className="flex min-h-touch items-start gap-3 p-3 text-sm">
                      <input type="checkbox" name="subOrderId" value={p.sub_order_id} className="mt-1" />
                      <span className="flex flex-col gap-1">
                        <span className="font-medium">{p.ref_no} · {p.order_no} {p.recipient_code && <span className="text-gray-500">({p.recipient_code})</span>}</span>
                        <span className="text-xs text-gray-500">{p.lines.join("，")}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </AdminForm>
          )}
        </Section>
      )}

      <Section title={t("parcelsTitle", { n: parcels.length })}
        aside={parcels.length ? `${t("cartons")} ${sum("cartons")} · ${formatNumber(sum("weight_kg"), l)} kg · ${formatNumber(sum("volume_cbm"), l, 3)} m³` : undefined}>
        {parcels.length === 0 ? <p className="text-sm text-gray-500">{t("noParcels")}</p> : (
          <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200 bg-paper">
            {parcels.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-col">
                    <span className="font-medium">{p.label_no} · {p.order_no} {p.recipient_code && <span className="text-gray-500">({p.recipient_code})</span>}</span>
                    <span className="text-xs text-gray-500 tabular-nums">
                      {t("cartons")} {p.cartons ?? 0} · {formatNumber(Number(p.weight_kg ?? 0), l)} kg · {formatNumber(Number(p.volume_cbm ?? 0), l, 3)} m³
                      {p.tag_code && <> · GPS {p.tag_code}</>}
                    </span>
                  </span>
                  <Badge tone={p.status === "packing" ? "todo" : "done"}>{tp(`status.${p.status}`)}</Badge>
                </div>
                {isWarehouse && p.status === "packing" && batch.status === "packing" && (
                  <AdminForm action={bindGpsAction} submitLabel={t("bind")}>
                    <input type="hidden" name="parcelId" value={p.id} />
                    <div className="grid gap-3 tablet:grid-cols-2">
                      <Field label={t("tagCode")}>
                        <input name="tagCode" list={`tags-${p.id}`} required maxLength={64} className={inputCls} placeholder={t("tagScan")} />
                        <datalist id={`tags-${p.id}`}>{freeTags.map((c) => <option key={c} value={c} />)}</datalist>
                      </Field>
                      <Field label={t("tagPhoto")}>
                        <input type="file" name="photo" required accept="image/jpeg,image/png,image/webp" capture="environment" className="text-sm" />
                      </Field>
                    </div>
                  </AdminForm>
                )}
                {isWarehouse && p.tag_code && unbindable && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-gray-700">{t("unbind")}</summary>
                    <AdminForm action={unbindGpsAction} submitLabel={t("unbindConfirm")} danger>
                      <input type="hidden" name="parcelId" value={p.id} />
                      <input name="reason" required maxLength={300} placeholder={t("unbindReason")} className={inputCls} />
                    </AdminForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        {!isWarehouse && <p className="text-xs text-gray-500">{t("bindWarehouseOnly")}</p>}
      </Section>

      <Section title={t("customsTitle")}>
        <ol className="flex flex-col gap-2 text-sm">
          {NODES.map((n) => {
            const e = events.find((x) => x.node === n);
            return (
              <li key={n} className={`flex flex-wrap items-center gap-2 ${e ? "" : "text-gray-500"}`}>
                <span aria-hidden>{e ? "●" : "○"}</span>{tcu(`node.${n}`)}
                {e && <span className="text-xs text-gray-500">{formatDateTime(e.occurred_at, l)}{e.note ? ` · ${e.note}` : ""}</span>}
              </li>
            );
          })}
        </ol>
        {nodes.length > 0 && (
          <AdminForm action={customsEventAction} submitLabel={t("recordNode")}>
            <input type="hidden" name="batchId" value={batch.id} />
            <div className="grid gap-3 tablet:grid-cols-3">
              <Field label={t("node")}>
                <select name="node" className={inputCls}>{nodes.map((n) => <option key={n} value={n}>{tcu(`node.${n}`)}</option>)}</select>
              </Field>
              <Field label={t("occurredAt")}><input type="datetime-local" name="occurredAt" className={inputCls} /></Field>
              <Field label={t("note")}><input name="note" maxLength={300} className={inputCls} /></Field>
            </div>
          </AdminForm>
        )}
      </Section>

      <Section title={t("docsTitle")}>
        {docs.length === 0 ? <p className="text-sm text-gray-500">{t("noDocs")}</p> : (
          <TableWrap>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-100">
                {docs.map((d) => {
                  const href = d.file_url ? docLinks.get(d.file_url) : undefined;
                  return (
                    <tr key={d.id}>
                      <td className="p-3">{t(`docTypes.${d.doc_type}`)}</td>
                      <td className="p-3">{d.doc_no ?? "—"}</td>
                      <td className="p-3 text-gray-500">{formatDate(d.created_at, l)}</td>
                      <td className="p-3 text-right">{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline">{t("open")}</a> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
        <AdminForm action={addCustomsDocAction} submitLabel={t("uploadDoc")}>
          <input type="hidden" name="batchId" value={batch.id} />
          <div className="grid gap-3 tablet:grid-cols-3">
            <Field label={t("docType")}>
              <select name="docType" className={inputCls} defaultValue="container_photo">
                {(["container_photo", "invoice", "packing_list", "bl", "export_decl", "coo", "other"] as const).map((d) => <option key={d} value={d}>{t(`docTypes.${d}`)}</option>)}
              </select>
            </Field>
            <Field label={t("docNo")}><input name="docNo" maxLength={80} className={inputCls} /></Field>
            <Field label={t("file")}><input type="file" name="file" multiple required accept="image/jpeg,image/png,image/webp,application/pdf" className="text-sm" /></Field>
          </div>
        </AdminForm>
      </Section>
    </div>
  );
}
