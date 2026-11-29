import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ROLES } from "@/lib/auth/roles";
import { changeAccountScope, listManagedAccounts } from "@/lib/sites-backend/account-admin";
import { bootstrapAdminAccount, canReadFactoryDispatch, canReadOrder, ensureCustomerAccount, findSitesAccount } from "@/lib/sites-backend/accounts";

let sqlite: DatabaseSync;
const db = {
  prepare(sql: string) {
    const statement = sqlite.prepare(sql);
    let values: (number | string)[] = [];
    return {
      bind(...parameters: (number | string)[]) { values = parameters; return this; },
      async first<T>() { return (statement.get(...values) as T | undefined) ?? null; },
      async all<T>() { return { results: statement.all(...values) as T[] }; },
      async run() { return statement.run(...values); },
    };
  },
};

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../../../../drizzle/001_accounts.sql", import.meta.url), "utf8"));
  const insert = sqlite.prepare("INSERT INTO sites_accounts (user_id, role, factory_id) VALUES (?, ?, ?)");
  for (const role of ROLES) insert.run(role, role, role === "factory" ? "factory-a" : null);
  sqlite.exec(readFileSync(new URL("../../../../drizzle/002_catalog.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../../../../drizzle/003_account_admin.sql", import.meta.url), "utf8"));
  sqlite.prepare("UPDATE sites_accounts SET assigned_countries = ?, changed_by = 'admin' WHERE user_id = 'cs'")
    .run(JSON.stringify(["VN"]));
});

afterEach(() => sqlite.close());

describe("Sites backend accounts", () => {
  it("registers new visitors as customers and never changes existing roles or activates suspended accounts", async () => {
    expect(await ensureCustomerAccount(db, { id: "new", email: null })).toMatchObject({ role: "customer" });
    expect(await ensureCustomerAccount(db, { id: "admin", email: null })).toMatchObject({ role: "admin" });
    sqlite.exec("UPDATE sites_accounts SET is_active = 0, changed_by = 'system' WHERE user_id = 'admin'");
    expect(await ensureCustomerAccount(db, { id: "admin", email: null })).toBeNull();
    expect(await findSitesAccount(db, null)).toBeNull();
  });

  it("isolates order access across every role and anonymous visitors", async () => {
    const order = { customerId: "customer", createdBy: "someone-else", countryCode: "VN", paymentConfirmed: true };
    const visible = [];
    for (const role of ROLES) {
      if (canReadOrder(await findSitesAccount(db, role), order)) visible.push(role);
    }
    expect(visible).toEqual(["customer", "finance", "cs", "cs_lead", "admin"]);
    expect(canReadOrder(null, order)).toBe(false);
    const agent = await findSitesAccount(db, "cs");
    const lead = await findSitesAccount(db, "cs_lead");
    expect(canReadOrder(agent, { ...order, countryCode: "ID" })).toBe(false);
    expect(canReadOrder(lead, { ...order, countryCode: "ID" })).toBe(true);
    expect(canReadOrder(agent, { ...order, paymentConfirmed: false })).toBe(false);
    expect(canReadOrder(agent, { ...order, createdBy: "cs", paymentConfirmed: false })).toBe(true);
  });

  it("allows only an active administrator to change another account and audits the change", async () => {
    const change = { userId: "customer", role: "cs", factoryId: "", countries: "vn, ID, VN", active: true };
    expect(await changeAccountScope(db, "finance", change)).toBe(false);
    expect(await listManagedAccounts(db, "finance")).toEqual([]);
    expect(await changeAccountScope(db, "admin", { ...change, userId: "admin" })).toBe(false);
    expect(await changeAccountScope(db, "admin", change)).toBe(true);
    expect(await findSitesAccount(db, "customer")).toMatchObject({ role: "cs", countries: ["ID", "VN"] });
    expect(sqlite.prepare("SELECT actor_id, new_role FROM sites_role_audit WHERE subject_id = 'customer'").get())
      .toMatchObject({ actor_id: "admin", new_role: "cs" });
    expect(await changeAccountScope(db, "admin", { ...change, role: "factory", factoryId: "missing", countries: "" }))
      .toBe(false);
  });

  it("bootstraps only the configured signed-in identity and preserves an existing administrator", async () => {
    const identity = { id: "first", email: "first@example.test" };
    expect(await bootstrapAdminAccount(db, identity, "other")).toBeNull();
    expect(await bootstrapAdminAccount(db, identity, "first")).toBeNull();
    sqlite.exec("DELETE FROM sites_accounts WHERE user_id = 'admin'");
    await ensureCustomerAccount(db, identity);
    expect(await bootstrapAdminAccount(db, identity, "first")).toMatchObject({ role: "admin" });
  });

  it("isolates dispatches by factory and prevents rewriting role audit entries", async () => {
    const factory = await findSitesAccount(db, "factory");
    expect(canReadFactoryDispatch(factory, "factory-a")).toBe(true);
    expect(canReadFactoryDispatch(factory, "factory-b")).toBe(false);
    expect(canReadFactoryDispatch(await findSitesAccount(db, "warehouse"), "factory-a")).toBe(false);
    sqlite.exec("INSERT INTO sites_role_audit (actor_id, subject_id, old_role, new_role) VALUES ('admin','new','customer','cs')");
    expect(() => sqlite.exec("DELETE FROM sites_role_audit")).toThrow("append_only");
    expect(() => sqlite.exec("UPDATE sites_role_audit SET new_role = 'admin'")).toThrow("append_only");
  });
});
