import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { saveShipment } from "../actions";
import { listEligibleDispatches, NEXT_SHIPMENT_STATUS } from "@/lib/sites-backend/shipment-operations";
import { getWarehouseShipmentBatch } from "@/lib/sites-backend/shipment-tracking";

export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [sites, common, t, customs, feedback] = await Promise.all([
    currentSitesAccount(), getTranslations("common"), getTranslations("batch"), getTranslations("customs.node"), searchParams,
  ]);
  if (sites.status !== "signed-in") notFound();
  const detail = await getWarehouseShipmentBatch(sites.db, sites.account.userId, id);
  if (!detail) notFound();
  const status = detail.batch.status;
  const dispatches = status === "packing"
    ? await listEligibleDispatches(sites.db, sites.account.userId, id) : [];
  const recorded = new Set(detail.customs.map(({ node }) => node));
  const customsNode = status === "export_customs"
    ? ["pending_export", "exported", "released"].find((node) => !recorded.has(node))
    : status === "dest_customs"
      ? ["dest_clearing", "cleared"].find((node) => !recorded.has(node))
      : undefined;
  const next = NEXT_SHIPMENT_STATUS[status];
  const canAdvance = next && !customsNode
    && (status !== "packing" || (detail.parcels.length > 0 && detail.parcels.every(({ gps_tag }) => gps_tag)));
  const action = saveShipment.bind(null, locale);
  const button = "w-fit bg-ink p-2 text-paper";
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="space-y-4">
      <Link href="/warehouse/batches" className="underline">{common("back")}</Link>
      <h1 className="text-xl font-medium">{detail.batch.batch_no}</h1>
      <p>{detail.batch.dest_country} · {t(`status.${detail.batch.status}`)}</p>
      {feedback.result === "saved" && <p role="status">{t("saved")}</p>}
      {feedback.result === "invalid" && <p role="alert">{t("invalid")}</p>}
      {dispatches.length > 0 && (
        <form action={action} className="grid gap-3 border p-4">
          <input type="hidden" name="operation" value="add" />
          <input type="hidden" name="id" value={id} />
          <label>{t("dispatch")} <select name="dispatch" className="border p-2">
            {dispatches.map((dispatch) => <option key={dispatch.id}>{dispatch.id}</option>)}
          </select></label>
          <label>{t("label")} <input className="border p-2" name="label" required maxLength={128} /></label>
          <button className={button}>{t("addParcel")}</button>
        </form>
      )}
      <h2 className="text-lg font-medium">{t("parcels")}</h2>
      {detail.parcels.length === 0 ? <p>{common("empty")}</p> : (
        <ul className="grid gap-2">
          {detail.parcels.map((parcel) => (
            <li key={parcel.label_no} className="border p-3">
              <p>{parcel.label_no} · {t(parcel.gps_tag ? "gpsTag" : "gpsPending", { tag: parcel.gps_tag ?? "" })}</p>
              {status === "packing" && (
                <form action={action} className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="operation" value="gps" />
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="label" value={parcel.label_no} />
                  <label>{t("tagInput")} <input className="border p-2" name="tag" defaultValue={parcel.gps_tag ?? ""} required maxLength={128} /></label>
                  <button className={button}>{t("bindGps")}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {customsNode && (
        <form action={action}>
          <input type="hidden" name="operation" value="customs" />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="node" value={customsNode} />
          <button className={button}>{t("recordCustoms", { node: customs(customsNode) })}</button>
        </form>
      )}
      {canAdvance && (
        <form action={action}>
          <input type="hidden" name="operation" value="advance" />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="current" value={status} />
          <button className={button}>{t("advance", { status: t(`status.${next}`) })}</button>
        </form>
      )}
      <h2 className="text-lg font-medium">{t("milestones")}</h2>
      {detail.customs.length > 0 && (
        <ol className="grid gap-2 border-l pl-4">
          {detail.customs.map((event) => {
            const iso = event.created_at.replace(" ", "T") + "Z";
            return <li key={event.node}>{customs(event.node)} · <time dateTime={iso}>{date.format(new Date(iso))}</time></li>;
          })}
        </ol>
      )}
      {detail.events.length === 0 ? <p>{common("empty")}</p> : (
        <ol className="grid gap-2 border-l pl-4">
          {detail.events.map((event) => {
            const iso = event.created_at.replace(" ", "T") + "Z";
            return <li key={event.id}>{t(`status.${event.status}`)} · <time dateTime={iso}>{date.format(new Date(iso))}</time></li>;
          })}
        </ol>
      )}
    </section>
  );
}
