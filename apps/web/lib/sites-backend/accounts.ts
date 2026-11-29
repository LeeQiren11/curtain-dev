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
    SELECT user_id, email, role, factory_id, is_active, assigned_countries AS countries
    FROM sites_accounts WHERE user_id = ?
  `).bind(userId).first<AccountRow>();
  if (!row || row.is_active !== 1 || !isRole(row.role)) return null;
  return {
    userId: row.user_id,
    email: row.email,
    role: row.role,
    factoryId: row.factory_id,
    countries: row.role === "cs" && row.countries ? JSON.parse(row.countries) as string[] : [],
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

export async function bootstrapAdminAccount(
  db: AccountsDatabase,
  identity: { id: string; email: string },
  adminId: string,
) {
  if (!adminId || identity.id !== adminId) return null;
  await db.prepare(`
    INSERT INTO sites_accounts (user_id, email, role, changed_by)
    SELECT ?, ?, 'admin', ?
    WHERE NOT EXISTS (SELECT 1 FROM sites_accounts WHERE role = 'admin')
    ON CONFLICT (user_id) DO UPDATE SET role = 'admin', changed_by = excluded.changed_by
    WHERE sites_accounts.role = 'customer' AND sites_accounts.is_active = 1
  `).bind(identity.id, identity.email, identity.id).run();
  return findSitesAccount(db, identity.id);
}
