import type { CatalogDatabase } from "./catalog";

const activeAdmin = "EXISTS (SELECT 1 FROM sites_accounts WHERE user_id = ? AND role = 'admin' AND is_active = 1)";

export async function listMarketSettings(db: CatalogDatabase, actor: string) {
  const [markets, accounts] = await Promise.all([
    db.prepare(`
      SELECT country_code,currency,units_per_usd,rate_date,enabled FROM sites_market_rates
      WHERE ${activeAdmin} ORDER BY country_code
    `).bind(actor).all<{ country_code: string; currency: string; units_per_usd: number; rate_date: string; enabled: number }>(),
    db.prepare(`
      SELECT id,country_code,label,account_name,account_no,enabled FROM sites_collection_accounts
      WHERE ${activeAdmin} ORDER BY country_code,label,id LIMIT 200
    `).bind(actor).all<{ id: string; country_code: string; label: string; account_name: string; account_no: string; enabled: number }>(),
  ]);
  return { markets: markets.results, accounts: accounts.results };
}

export async function saveMarket(db: CatalogDatabase, actor: string, input: {
  country: string; currency: string; rate: number; date: string; enabled: boolean;
}) {
  if (!/^[A-Z]{2}$/.test(input.country) || !["IDR","VND"].includes(input.currency)
    || !Number.isInteger(input.rate) || input.rate < 1 || input.rate > 1000000
    || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return null;
  return db.prepare(`
    INSERT INTO sites_market_rates (country_code,currency,units_per_usd,rate_date,enabled,actor_id)
    SELECT ?,?,?,?,?,? WHERE date(?) = ? AND ${activeAdmin}
    ON CONFLICT (country_code) DO UPDATE SET currency=excluded.currency,units_per_usd=excluded.units_per_usd,
      rate_date=excluded.rate_date,enabled=excluded.enabled,actor_id=excluded.actor_id
    RETURNING country_code
  `).bind(input.country,input.currency,input.rate,input.date,Number(input.enabled),actor,input.date,input.date,actor)
    .first<{ country_code: string }>();
}

export async function saveCollectionAccount(db: CatalogDatabase, actor: string, input: {
  id: string; country: string; label: string; name: string; number: string; enabled: boolean;
}) {
  if ((input.id && !/^[0-9a-f-]{36}$/.test(input.id)) || !/^[A-Z]{2}$/.test(input.country)
    || [input.label,input.name,input.number].some((v) => !v || v.length > 128)) return null;
  return db.prepare(`
    INSERT INTO sites_collection_accounts (id,country_code,label,account_name,account_no,enabled,actor_id)
    SELECT ?,?,?,?,?,?,? WHERE ${activeAdmin}
      AND EXISTS (SELECT 1 FROM sites_market_rates WHERE country_code = ?)
    ON CONFLICT (id) DO UPDATE SET label=excluded.label,account_name=excluded.account_name,
      account_no=excluded.account_no,enabled=excluded.enabled,actor_id=excluded.actor_id
      WHERE sites_collection_accounts.country_code = excluded.country_code
    RETURNING id
  `).bind(input.id || crypto.randomUUID(),input.country,input.label,input.name,input.number,Number(input.enabled),
    actor,actor,input.country).first<{ id: string }>();
}
