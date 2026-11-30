import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { getWarehouseShipmentBatch } from "@/lib/sites-backend/shipment-tracking";

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [sites, common, t] = await Promise.all([
    currentSitesAccount(), getTranslations("common"), getTranslations("batch"),
  ]);
  if (sites.status !== "signed-in") notFound();
  const detail = await getWarehouseShipmentBatch(sites.db, sites.account.userId, id);
  if (!detail) notFound();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="space-y-4">
      <Link href="/warehouse/batches" className="underline">{common("back")}</Link>
      <h1 className="text-xl font-medium">{detail.batch.batch_no}</h1>
      <p>{detail.batch.dest_country} · {t(`status.${detail.batch.status}`)}</p>
      <h2 className="text-lg font-medium">{t("parcels")}</h2>
      {detail.parcels.length === 0 ? <p>{common("empty")}</p> : (
        <ul className="grid gap-2">
          {detail.parcels.map((parcel) => (
            <li key={parcel.label_no} className="border p-3">
              {parcel.label_no} · {t(parcel.gps_tag ? "gpsTag" : "gpsPending", { tag: parcel.gps_tag ?? "" })}
            </li>
          ))}
        </ul>
      )}
      <h2 className="text-lg font-medium">{t("milestones")}</h2>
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
