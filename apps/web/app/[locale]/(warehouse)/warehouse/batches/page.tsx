import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { listWarehouseShipmentBatches } from "@/lib/sites-backend/shipment-tracking";

export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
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
  const href = "/warehouse/batches";

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-medium">{titles("whBatches")}</h1>
      {sites.status === "signed-in" && <Link href="/workspace" className="underline">{common("back")}</Link>}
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
