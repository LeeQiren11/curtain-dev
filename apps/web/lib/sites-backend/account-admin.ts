import { isRole } from "@/lib/auth/roles";
import type { CatalogDatabase } from "./catalog";

export async function listManagedAccounts(db: CatalogDatabase, actor: string) {
  const { results } = await db.prepare(`
    SELECT user_id, email, role, factory_id, is_active, assigned_countries
    FROM sites_accounts WHERE EXISTS (
      SELECT 1 FROM sites_accounts WHERE user_id = ? AND role = 'admin' AND is_active = 1
    )
    ORDER BY email, user_id LIMIT 200
  `).bind(actor).all<{
    user_id: string; email: string | null; role: string; factory_id: string | null;
    is_active: number; assigned_countries: string;
  }>();
  return results;
}

export async function changeAccountScope(db: CatalogDatabase, actor: string, input: {
  userId: string; role: string; factoryId: string; countries: string; active: boolean;
}) {
  if (!input.userId || input.userId === actor || !isRole(input.role)) return false;
  const factoryId = input.factoryId.trim();
  const countries = [...new Set(input.countries.toUpperCase().split(/[\s,]+/).filter(Boolean))].sort();
  if (input.role === "factory" ? !factoryId : Boolean(factoryId)) return false;
  if (countries.some((country) => !/^[A-Z]{2}$/.test(country))) return false;
  if (input.role === "cs" ? countries.length === 0 || countries.length > 50 : countries.length > 0) return false;

  const updated = await db.prepare(`
    UPDATE sites_accounts SET role = ?, factory_id = NULLIF(?, ''), assigned_countries = ?,
      is_active = ?, changed_by = ?
    WHERE user_id = ? AND user_id <> ?
      AND EXISTS (SELECT 1 FROM sites_accounts WHERE user_id = ? AND role = 'admin' AND is_active = 1)
      AND (? = '' OR EXISTS (SELECT 1 FROM sites_factories WHERE id = ?))
    RETURNING user_id
  `).bind(input.role, factoryId, JSON.stringify(countries), Number(input.active), actor,
    input.userId, actor, actor, factoryId, factoryId).first<{ user_id: string }>();
  return Boolean(updated);
}
