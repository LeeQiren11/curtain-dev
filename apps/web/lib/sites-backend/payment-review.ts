import type { CatalogDatabase } from "./catalog";

export async function submitSitesProof(db: CatalogDatabase, userId: string, input: {
  paymentId: string; accountId: string; hash: string; key: string;
}) {
  return db.prepare(`
    UPDATE sites_payments SET state = 'submitted', actor_id = ?, proof_hash = ?, proof_key = ?,
      account_snapshot = (
        SELECT json_object('id',c.id,'label',c.label,'account_name',c.account_name,'account_no',c.account_no)
        FROM sites_collection_accounts c WHERE c.id = ?
      ), finance_amount = NULL, finance_reviewer = NULL, review_note = NULL
    WHERE id = ? AND state IN ('pending','partial','rejected')
      AND NOT EXISTS (SELECT 1 FROM sites_proof_history WHERE sha256 = ?)
      AND EXISTS (
        SELECT 1 FROM sites_orders o
        JOIN sites_accounts a ON a.user_id = o.customer_id AND a.role = 'customer' AND a.is_active = 1
        JOIN sites_collection_accounts c ON c.country_code = o.country_code AND c.enabled = 1
        WHERE o.id = sites_payments.order_id AND o.customer_id = ? AND c.id = ?
          AND (sites_payments.kind <> 'balance' OR o.payment_state IN ('first_confirmed','balance_review'))
      )
    RETURNING id
  `).bind(userId, input.hash, input.key, input.accountId, input.paymentId, input.hash, userId, input.accountId)
    .first<{ id: string }>();
}

export async function reviewSitesPayment(db: CatalogDatabase, actorId: string, input: {
  paymentId: string; decision: "approve" | "reject"; amount: number; note: string;
}) {
  if (!Number.isSafeInteger(input.amount) || input.amount < 0 || input.amount > 90000000000000) return null;
  const note = input.note.trim();
  if (note.length > 1000 || (input.decision === "reject" && !note)) return null;
  const approve = input.decision === "approve";
  return db.prepare(`
    WITH reviewer AS (SELECT role FROM sites_accounts WHERE user_id = ? AND is_active = 1)
    UPDATE sites_payments SET
      state = CASE
        WHEN ? = 0 THEN CASE WHEN received_amount > 0 THEN 'partial' ELSE 'rejected' END
        WHEN ? < due_amount THEN 'partial'
        WHEN finance_reviewer IS NULL AND (? - due_amount) * 100 > due_amount THEN 'submitted'
        ELSE 'approved' END,
      received_amount = CASE
        WHEN ? = 0 OR (finance_reviewer IS NULL AND (? - due_amount) * 100 > due_amount)
          THEN received_amount ELSE ? END,
      finance_amount = CASE WHEN ? = 1 AND finance_reviewer IS NULL AND (? - due_amount) * 100 > due_amount THEN ? ELSE finance_amount END,
      finance_reviewer = CASE WHEN ? = 1 AND finance_reviewer IS NULL AND (? - due_amount) * 100 > due_amount THEN ? ELSE finance_reviewer END,
      actor_id = ?, review_note = NULLIF(?, '')
    WHERE id = ? AND state = 'submitted'
      AND (
        (finance_reviewer IS NULL AND (SELECT role FROM reviewer) IN ('finance','admin')
          AND (? = 0 OR (? >= received_amount AND
            ((? - due_amount) * 100 <= due_amount OR (length(?) > 0 AND (SELECT role FROM reviewer) = 'finance')))))
        OR (finance_reviewer IS NOT NULL AND (SELECT role FROM reviewer) = 'admin'
          AND finance_reviewer <> ? AND (? = 0 OR ? = finance_amount))
      )
    RETURNING state
  `).bind(actorId, Number(approve), input.amount, input.amount, Number(approve), input.amount, input.amount,
    Number(approve), input.amount, input.amount, Number(approve), input.amount, actorId, actorId, note,
    input.paymentId, Number(approve), input.amount, input.amount, note, actorId, Number(approve), input.amount)
    .first<{ state: string }>();
}

export async function listReviewQueue(db: CatalogDatabase, actorId: string) {
  const { results } = await db.prepare(`
    SELECT p.id, p.due_amount, p.received_amount, p.finance_amount, p.review_note, o.currency
    FROM sites_payments p JOIN sites_orders o ON o.id = p.order_id
    JOIN sites_accounts a ON a.user_id = ? AND a.is_active = 1
    WHERE p.state = 'submitted' AND (
      a.role = 'admin' OR (a.role = 'finance' AND p.finance_reviewer IS NULL)
    )
    ORDER BY o.created_at, p.id LIMIT 100
  `).bind(actorId).all<{
    id: string; due_amount: number; received_amount: number;
    finance_amount: number | null; review_note: string | null; currency: string;
  }>();
  return results;
}
