import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { saveShipment } from "./actions";
import { listShipmentDestinations, SHIPMENT_MODES } from "@/lib/sites-backend/shipment-operations";
import { listWarehouseShipmentBatches } from "@/lib/sites-backend/shipment-tracking";

export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string; result?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [sites, titles, common, batch, query] = await Promise.all([
    currentSitesAccount(), getTranslations("page"), getTranslations("common"),
    getTranslations("batch"), searchParams,
  ]);
  const requestedPage = Number(query.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1_000_000
    ? requestedPage
    : 1;
  const result = sites.status === "signed-in"
    ? await listWarehouseShipmentBatches(sites.db, sites.account.userId, page)
    : null;
  const countries = sites.status === "signed-in"
    ? await listShipmentDestinations(sites.db, sites.account.userId) : [];
  const action = saveShipment.bind(null, locale);
  const href = "/warehouse/batches";

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-medium">{titles("whBatches")}</h1>
      {sites.status === "signed-in" && <Link href="/workspace" className="underline">{common("back")}</Link>}
      {query.result === "invalid" && <p role="alert">{batch("invalid")}</p>}
      {countries.length > 0 && (
        <form action={action} className="grid gap-3 border p-4">
          <input type="hidden" name="operation" value="create" />
          <label>{batch("number")} <input className="border p-2" name="number" required maxLength={128} /></label>
          <label>{batch("destination")} <select className="border p-2" name="country">
            {countries.map(({ country_code }) => <option key={country_code}>{country_code}</option>)}
          </select></label>
          <label>{batch("transport")} <select className="border p-2" name="mode">
            {SHIPMENT_MODES.map((mode) => <option key={mode} value={mode}>{batch(`mode.${mode}`)}</option>)}
          </select></label>
          <button className="w-fit bg-ink p-2 text-paper">{batch("create")}</button>
        </form>
      )}
      {result?.batches.length ? (
        <ul className="grid gap-3">
          {result.batches.map((row) => (
            <li key={row.id} className="grid gap-1 border p-4">
              <Link className="font-medium underline" href={`${href}/${encodeURIComponent(row.id)}`}>{row.batch_no}</Link>
              <p>{row.dest_country} · {batch(`status.${row.status}`)}</p>
            </li>
          ))}
        </ul>
      ) : <p>{common("empty")}</p>}
      {result && <div className="flex gap-4">
        {page > 1 && <Link className="underline" href={{ pathname: href, query: { page: page - 1 } }}>{common("previous")}</Link>}
        {result.hasNext && <Link className="underline" href={{ pathname: href, query: { page: page + 1 } }}>{common("next")}</Link>}
      </div>}
    </section>
  );
}
