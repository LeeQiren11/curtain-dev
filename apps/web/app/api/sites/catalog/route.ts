import { getPublicCatalog } from "@/lib/sites-backend/catalog-server";

export async function GET(request: Request) {
  const ids = [...new Set(new URL(request.url).searchParams.getAll("id"))];
  if (ids.length > 90 || ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) {
    return Response.json({ error: "invalid_sku" }, { status: 400 });
  }
  const catalog = await getPublicCatalog();
  if (!catalog) return Response.json({ error: "catalog_unavailable" }, { status: 503 });
  return Response.json((await catalog.listSkus(ids)).map(({ sell_price_usd, ...sku }) => {
    void sell_price_usd;
    return sku;
  }));
}
