import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ROLES } from "@/lib/auth/roles";
import { canReadFactoryDispatch, canReadOrder, ensureCustomerAccount, findSitesAccount } from "@/lib/sites-backend/accounts";

let sqlite: DatabaseSync;
const db = {
  prepare(sql: string) {
    const statement = sqlite.prepare(sql);
    let values: string[] = [];
    return {
      bind(...parameters: string[]) { values = parameters; return this; },
      async first<T>() { return (statement.get(...values) as T | undefined) ?? null; },
      async run() { return statement.run(...values); },
    };
  },
};

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../../lib/sites-backend/001-accounts.sql", import.meta.url), "utf8"));
  const insert = sqlite.prepare("INSERT INTO sites_accounts (user_id, role, factory_id) VALUES (?, ?, ?)");
  for (const role of ROLES) insert.run(role, role, role === "factory" ? "factory-a" : null);
  sqlite.exec("INSERT INTO sites_cs_countries VALUES ('cs', 'VN');");
});

afterEach(() => sqlite.close());

describe("Sites backend accounts", () => {
  it("registers new visitors as customers and never changes existing roles or activates suspended accounts", async () => {
    expect(await ensureCustomerAccount(db, { id: "new", email: null })).toMatchObject({ role: "customer" });
    expect(await ensureCustomerAccount(db, { id: "admin", email: null })).toMatchObject({ role: "admin" });
    sqlite.exec("UPDATE sites_accounts SET is_active = 0 WHERE user_id = 'admin'");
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
