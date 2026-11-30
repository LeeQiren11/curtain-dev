import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { sitesRuntime } from "@/lib/sites-backend/runtime";
import { attachCatalogMedia } from "@/lib/sites-backend/catalog-admin";
import { checkUpload } from "@/lib/security/upload";
import { rateLimit, LIMITS } from "@/lib/security/rate-limit";
import { UPLOAD_MAX_BYTES } from "@/lib/storage/buckets";
import { isLocale } from "@/lib/i18n/config";

export async function POST(request: Request) {
  const url = new URL(process.env.APP_BASE_URL ?? request.url);
  if (request.headers.get("origin") !== url.origin) return new Response(null, { status: 403 });
  const session = await currentSitesAccount();
  if (session.status !== "signed-in" || session.account.role !== "admin") return new Response(null, { status: 403 });
  const bucket = sitesRuntime()?.BUCKET;
  if (!bucket) return new Response(null, { status: 503 });
  if (!rateLimit(`catalog-media:${session.account.userId}`, LIMITS.upload.limit, LIMITS.upload.windowMs)) {
    return new Response(null, { status: 429 });
  }
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > UPLOAD_MAX_BYTES + 65536) {
    return new Response(null, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const id = form?.get("sku");
  const locale = form?.get("locale");
  if (!(file instanceof File) || typeof id !== "string" || !id || id.length > 128 || !isLocale(locale)) {
    return new Response(null, { status: 400 });
  }
  const done = (status: string) => Response.redirect(new URL(`/${locale}/admin/products?result=${status}&sku=${encodeURIComponent(id)}#catalog-uploads`, url), 303);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkUpload(bytes, file.type);
  if (!check.ok) return done("invalid");
  const key = `${crypto.randomUUID()}.${check.ext}`;
  const objectKey = `catalog-media/${key}`;
  await bucket.put(objectKey, bytes, { httpMetadata: { contentType: check.mime } });
  try {
    if (await attachCatalogMedia(session.db, session.account.userId, id, key, check.ext === "pdf")) return done("saved");
  } catch {
    // Drop the unreferenced object if the database write fails.
  }
  await bucket.delete(objectKey);
  return done("invalid");
}
