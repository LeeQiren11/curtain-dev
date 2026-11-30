import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { sitesRuntime } from "@/lib/sites-backend/runtime";

const mime: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ext = /^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/.exec(key)?.[1];
  const runtime = sitesRuntime();
  if (!ext || !runtime?.DB || !runtime.BUCKET) return new Response(null, { status: 404 });
  const visibility = ext === "pdf"
    ? await runtime.DB.prepare(`SELECT 1 FROM sites_public_skus s JOIN sites_products p ON p.id=s.product_id
        WHERE p.catalog_key=? LIMIT 1`).bind(key).first()
    : await runtime.DB.prepare(`SELECT 1 FROM sites_public_skus s JOIN json_each(s.images) img
        WHERE img.value=? LIMIT 1`).bind(`/api/sites/catalog-media/${key}`).first();
  if (!visibility) {
    const session = await currentSitesAccount();
    if (session.status !== "signed-in" || session.account.role !== "admin") return new Response(null, { status: 404 });
  }
  const object = await runtime.BUCKET.get(`catalog-media/${key}`);
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, { headers: {
    "Content-Type": mime[ext] ?? "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
    ...(ext === "pdf" ? {"Content-Disposition": 'attachment; filename="catalog.pdf"'} : {}),
  } });
}
