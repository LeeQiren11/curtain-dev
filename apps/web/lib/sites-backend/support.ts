import type { CatalogDatabase } from "./catalog";

const staff = "(a.role IN ('admin','cs_lead') OR (a.role='cs' AND m.country_code IN (SELECT value FROM json_each(a.assigned_countries))))";

export async function listSupportThreads(db: CatalogDatabase, actor: string) {
  const { results } = await db.prepare(`
    SELECT m.customer_id,m.country_code,c.email,MAX(m.id) AS latest
    FROM sites_support_messages m JOIN sites_accounts c ON c.user_id=m.customer_id
    JOIN sites_accounts a ON a.user_id=? AND a.is_active=1
    WHERE ${staff} GROUP BY m.customer_id,m.country_code ORDER BY latest DESC LIMIT 100
  `).bind(actor).all<{ customer_id: string; country_code: string; email: string | null }>();
  return results;
}

export async function readSupportThread(db: CatalogDatabase, actor: string, customer: string, country: string) {
  const { results } = await db.prepare(`
    SELECT m.id,m.from_staff,m.body,m.created_at FROM sites_support_messages m
    JOIN sites_accounts a ON a.user_id=? AND a.is_active=1
    WHERE m.customer_id=? AND m.country_code=?
      AND ((a.role='customer' AND a.user_id=m.customer_id) OR ${staff})
    ORDER BY m.id DESC LIMIT 100
  `).bind(actor,customer,country).all<{ id: number; from_staff: number; body: string; created_at: string }>();
  return results.reverse();
}

export async function postSupportMessage(db: CatalogDatabase, actor: string, customer: string, country: string, body: string) {
  return db.prepare(`
    INSERT INTO sites_support_messages(customer_id,country_code,author_id,from_staff,body)
    SELECT ?,?,a.user_id,CASE WHEN a.role='customer' THEN 0 ELSE 1 END,?
    FROM sites_accounts a WHERE a.user_id=? AND a.is_active=1 AND (
      (a.role='customer' AND a.user_id=?)
      OR EXISTS (SELECT 1 FROM sites_support_messages m
        WHERE m.customer_id=? AND m.country_code=? AND ${staff})
    )
    RETURNING id
  `).bind(customer,country,body,actor,customer,customer,country).first<{ id: number }>();
}
