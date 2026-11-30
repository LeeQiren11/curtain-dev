import type { CatalogDatabase } from "./catalog";

const staff = "(a.role IN ('admin','cs_lead') OR (a.role='cs' AND q.country_code IN (SELECT value FROM json_each(a.assigned_countries))))";

export async function createCatalogQuote(db: CatalogDatabase, actor: string, input: {
  sku: string; country: string; quantity: number; note: string;
}) {
  return db.prepare(`
    INSERT INTO sites_catalog_quotes(id, customer_id, sku_id, country_code, quantity, note)
    SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM sites_accounts WHERE user_id=? AND role='customer' AND is_active=1)
      AND EXISTS (SELECT 1 FROM sites_public_skus WHERE id=? AND moq<=?)
    RETURNING id
  `).bind(crypto.randomUUID(), actor, input.sku, input.country, input.quantity, input.note,
    actor, input.sku, input.quantity).first<{ id: string }>();
}

export async function listCatalogQuotes(db: CatalogDatabase, actor: string) {
  const { results } = await db.prepare(`
    SELECT q.id,q.sku_id,s.sku_code,q.country_code,q.quantity,q.note,q.amount,q.reply
    FROM sites_catalog_quotes q JOIN sites_skus s ON s.id=q.sku_id
    JOIN sites_accounts a ON a.user_id=? AND a.is_active=1
    WHERE (a.role='customer' AND q.customer_id=a.user_id) OR ${staff}
    ORDER BY q.created_at DESC, q.id LIMIT 100
  `).bind(actor).all<{
    id: string; sku_id: string; sku_code: string; country_code: "ID" | "VN"; quantity: number;
    note: string; amount: number | null; reply: string | null;
  }>();
  return results;
}

export async function answerCatalogQuote(db: CatalogDatabase, actor: string, input: {
  quote: string; amount: number; reply: string;
}) {
  return db.prepare(`
    UPDATE sites_catalog_quotes AS q SET amount=?, reply=?, quoted_by=?
    WHERE q.id=? AND q.amount IS NULL
      AND EXISTS (SELECT 1 FROM sites_accounts a WHERE a.user_id=? AND a.is_active=1 AND ${staff})
    RETURNING id
  `).bind(input.amount,input.reply,actor,input.quote,actor).first<{ id: string }>();
}
