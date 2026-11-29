import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { sitesRuntime } from "@/lib/sites-backend/runtime";
import { submitSitesProof } from "@/lib/sites-backend/payment-review";
import { checkUpload, sha256Hex } from "@/lib/security/upload";
import { UPLOAD_MAX_BYTES } from "@/lib/storage/buckets";
import { isLocale } from "@/lib/i18n/config";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";

export async function POST(request: Request) {
  // OpenNext can rebuild the incoming URL with its internal origin.
  const url = new URL(process.env.APP_BASE_URL ?? request.url);
  if (request.headers.get("origin") !== url.origin) return new Response(null, { status: 403 });
  const session = await currentSitesAccount();
  if (session.status !== "signed-in" || session.account.role !== "customer") {
    return new Response(null, { status: 403 });
  }
  const bucket = sitesRuntime()?.BUCKET;
  if (!bucket) return new Response(null, { status: 503 });
  const limit = LIMITS.upload;
  if (!rateLimit(`payment-proof:${session.account.userId}`, limit.limit, limit.windowMs)) {
    return new Response(null, { status: 429 });
  }
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > UPLOAD_MAX_BYTES + 65536) {
    return new Response(null, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const proof = form?.get("file");
  const paymentId = form?.get("paymentId");
  const accountId = form?.get("accountId");
  const locale = form?.get("locale");
  const orderId = typeof paymentId === "string"
    ? /^([0-9a-f-]{36})-[12]$/.exec(paymentId)?.[1]
    : undefined;
  if (!form || !(proof instanceof File) || typeof paymentId !== "string" || !orderId
    || typeof accountId !== "string" || accountId.length > 128 || !isLocale(locale)) {
    return new Response(null, { status: 400 });
  }
  const done = (error?: string) =>
    Response.redirect(new URL(`/${locale}/orders/${orderId}${error ? `?proof=${error}` : ""}`, url), 303);
  const bytes = new Uint8Array(await proof.arrayBuffer());
  const check = checkUpload(bytes, proof.type);
  if (!check.ok) return done(check.code);
  const key = `payment-proofs/${crypto.randomUUID()}.${check.ext}`;
  await bucket.put(key, bytes, { httpMetadata: { contentType: check.mime } });
  const submitted = await submitSitesProof(session.db, session.account.userId, {
    paymentId, accountId, key, hash: sha256Hex(bytes),
  });
  if (submitted) return done();
  await bucket.delete(key);
  return done("unknown_error");
}
