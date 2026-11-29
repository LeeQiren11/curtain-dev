import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { sitesRuntime } from "@/lib/sites-backend/runtime";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSitesAccount();
  const bucket = sitesRuntime()?.BUCKET;
  if (session.status !== "signed-in" || !bucket) return new Response(null, { status: 404 });
  const { id } = await params;
  const proof = await session.db.prepare(`
    SELECT p.proof_key FROM sites_payments p
    JOIN sites_accounts a ON a.user_id = ? AND a.is_active = 1 AND a.role IN ('finance','admin')
    WHERE p.id = ?
  `).bind(session.account.userId, id).first<{ proof_key: string | null }>();
  if (!proof?.proof_key) return new Response(null, { status: 404 });
  const object = await bucket.get(proof.proof_key);
  if (!object) return new Response(null, { status: 404 });
  const extension = proof.proof_key.split(".").at(-1) ?? "bin";
  return new Response(object.body, { headers: {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="payment-proof.${extension}"`,
    "X-Content-Type-Options": "nosniff",
  } });
}
