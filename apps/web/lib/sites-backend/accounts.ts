import { isRole, type Role } from "@/lib/auth/roles";

type AccountRow = {
  user_id: string;
  email: string | null;
  role: string;
  factory_id: string | null;
  is_active: number;
  countries: string;
};

export type SitesAccount = {
  userId: string;
  email: string | null;
  role: Role;
  factoryId: string | null;
  countries: readonly string[];
};

type Statement = {
  bind(...values: string[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
};

export type AccountsDatabase = { prepare(sql: string): Statement };

export async function findSitesAccount(
  db: AccountsDatabase,
  userId: string | null,
): Promise<SitesAccount | null> {
  if (!userId) return null;
  const row = await db.prepare(`
    SELECT a.*, COALESCE((
      SELECT group_concat(c.country_code)
      FROM sites_cs_countries c WHERE c.user_id = a.user_id
    ), '') AS countries
    FROM sites_accounts a WHERE a.user_id = ?
  `).bind(userId).first<AccountRow>();
  if (!row || row.is_active !== 1 || !isRole(row.role)) return null;
  return {
    userId: row.user_id,
    email: row.email,
    role: row.role,
    factoryId: row.factory_id,
    countries: row.role === "cs" && row.countries ? row.countries.split(",") : [],
  };
}

/** Only pass the stable ID supplied by the verified hosting request identity. */
export async function ensureCustomerAccount(
  db: AccountsDatabase,
  identity: { id: string; email: string | null },
): Promise<SitesAccount | null> {
  if (!identity.id) return null;
  await db.prepare(`
    INSERT INTO sites_accounts (user_id, email) VALUES (?, NULLIF(?, ''))
    ON CONFLICT (user_id) DO NOTHING
  `).bind(identity.id, identity.email ?? "").run();
  return findSitesAccount(db, identity.id);
}

export function canReadOrder(
  account: SitesAccount | null,
  order: { customerId: string; createdBy: string; countryCode: string; paymentConfirmed: boolean },
): boolean {
  switch (account?.role) {
    case "admin":
    case "finance":
      return true;
    case "customer":
      return account.userId === order.customerId;
    case "cs_lead":
      return order.paymentConfirmed || order.createdBy === account.userId;
    case "cs":
      return account.countries.includes(order.countryCode)
        && (order.paymentConfirmed || order.createdBy === account.userId);
    default:
      return false;
  }
}

export function canReadFactoryDispatch(
  account: SitesAccount | null,
  factoryId: string,
): boolean {
  return account?.role === "admin"
    || (account?.role === "factory" && account.factoryId === factoryId);
}
