import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createSitesOrder, getCustomerOrder, listCustomerOrders } from "@/lib/sites-backend/orders";
import { listMarketSettings, saveCollectionAccount, saveMarket } from "@/lib/sites-backend/markets";
import { advanceDispatch, listDispatchWork } from "@/lib/sites-backend/dispatch";
import { reviewSitesPayment, submitSitesProof } from "@/lib/sites-backend/payment-review";

it("prices and authorizes checkout, snapshots payment terms, and enforces review transitions", async () => {
  const sql = new DatabaseSync(":memory:");
  try {
    for (const name of ["001_accounts", "002_catalog", "003_account_admin", "004_orders", "005_payment_review", "006_dispatch", "007_market_admin"]) {
      sql.exec(readFileSync(new URL(`../../../../drizzle/${name}.sql`, import.meta.url), "utf8"));
    }
    sql.exec(`
      INSERT INTO sites_accounts (user_id,role,factory_id)
        VALUES ('buyer','customer',NULL), ('buyer2','customer',NULL), ('factory','factory','f'),
          ('warehouse','warehouse',NULL), ('finance','finance',NULL), ('admin','admin',NULL);
      INSERT INTO sites_factories (id,code,name,published) VALUES ('f','f','{}',1);
      INSERT INTO sites_products (id,factory_id,name,category,published) VALUES ('p','f','{}','curtain',1);
      INSERT INTO sites_skus (id,product_id,sku_code,sell_price_cents,unit,moq,published)
        VALUES ('sku','p','SKU',1299,'m',10,1);
      INSERT INTO sites_market_rates (country_code,currency,units_per_usd,rate_date,enabled) VALUES ('ID','IDR',10000,date('now'),1);
      INSERT INTO sites_collection_accounts (id,country_code,label,account_name,account_no,enabled) VALUES ('bank','ID','Bank','Company','123',1);
    `);
    const db = {
      prepare(query: string) {
        const statement = sql.prepare(query);
        let values: (string | number)[] = [];
        return {
          bind(...parameters: (string | number)[]) { values = parameters; return this; },
          async first<T>() { return (statement.get(...values) as T | undefined) ?? null; },
          async all<T>() { return { results: statement.all(...values) as T[] }; },
        };
      },
    };
    const date = new Date().toISOString().slice(0, 10);
    const market = { country: "VN", currency: "VND", rate: 20000, date, enabled: true };
    expect(await saveMarket(db, "finance", market)).toBeNull();
    expect(await saveMarket(db, "admin", market)).toEqual({ country_code: "VN" });
    expect(await saveCollectionAccount(db, "admin", {
      id: "", country: "VN", label: "Test Bank", name: "Test", number: "123", enabled: true,
    })).toBeTruthy();
    expect(await listMarketSettings(db, "buyer")).toEqual({ markets: [], accounts: [] });
    expect((await listMarketSettings(db, "admin")).markets).toHaveLength(2);
    expect(() => sql.exec("DELETE FROM sites_market_audit")).toThrow("append_only");

    const input = {
      cart: [{ sku_id: "sku", qty: 10.5 }], country: "ID", plan: "deposit30" as const,
      consignee: { name: "Buyer", phone: "123456789", address: "Test address", city: "Test City" },
    };
    expect(await createSitesOrder(db, "factory", "bad", input)).toBeNull();
    expect(await createSitesOrder(db, "buyer", "low", { ...input, cart: [{ sku_id: "sku", qty: 9 }] })).toBeNull();
    const created = await createSitesOrder(db, "buyer", "request", input);
    expect(created).not.toBeNull();
    if (!created) throw new Error("Missing order");
    const id = created.id;
    expect(await createSitesOrder(db, "buyer", "request", input)).toEqual(created);
    expect(await listCustomerOrders(db, "buyer2")).toEqual({ orders: [], hasNext: false });
    expect((await listCustomerOrders(db, "buyer")).orders.map((order) => order.id)).toEqual([id]);
    expect(await listCustomerOrders(db, "buyer", 2)).toEqual({ orders: [], hasNext: false });
    expect(await getCustomerOrder(db, "buyer2", id)).toBeNull();
    const initial = await getCustomerOrder(db, "buyer", id);
    expect(initial?.order.total_local).toBe(1364000);
    expect(initial?.payments).toMatchObject([{ kind: "deposit", due_amount: 409200 }]);

    const proof = { paymentId: id + "-1", accountId: "bank", hash: "one", key: "key-one" };
    expect(await listDispatchWork(db, "factory")).toEqual([]);
    expect(await submitSitesProof(db, "buyer", { ...proof, paymentId: id + "-2" })).toBeNull();
    expect(await submitSitesProof(db, "factory", proof)).toBeNull();
    expect(await submitSitesProof(db, "buyer", proof)).toBeTruthy();
    expect(await submitSitesProof(db, "buyer", proof)).toBeNull();
    const review = { paymentId: proof.paymentId, decision: "approve" as const, amount: 100000, note: "" };
    expect(await reviewSitesPayment(db, "warehouse", review)).toBeNull();
    expect(await reviewSitesPayment(db, "finance", review)).toEqual({ state: "partial" });
    expect((await getCustomerOrder(db, "buyer", id))?.order.payment_state).toBe("unpaid");
    expect(await submitSitesProof(db, "buyer", proof)).toBeNull();
    expect(await submitSitesProof(db, "buyer", { ...proof, hash: "two", key: "key-two" })).toBeTruthy();
    const variance = { ...review, amount: 420000, note: "Recorded variance" };
    expect(await reviewSitesPayment(db, "finance", variance)).toEqual({ state: "submitted" });
    expect(await reviewSitesPayment(db, "finance", variance)).toBeNull();
    expect(await reviewSitesPayment(db, "admin", variance)).toEqual({ state: "approved" });
    const [work] = await listDispatchWork(db, "factory");
    expect(work).toMatchObject({ state: "dispatched", items: '[{"sku_code":"SKU","qty":10.5}]' });
    expect(work).not.toHaveProperty("order_id");
    if (!work) throw new Error("Missing dispatch");
    const shipment = { id: work.id, carrier: "Carrier", tracking: "TRACK1", arrival: "2026-12-09", grams: 500, volume: 1500 };
    expect(await advanceDispatch(db, "buyer", { ...shipment, next: "accepted" })).toBeNull();
    for (const next of ["accepted", "in_production", "shipped_to_warehouse"]) {
      expect(await advanceDispatch(db, "factory", { ...shipment, next })).toBeTruthy();
    }
    expect(await advanceDispatch(db, "warehouse", { ...shipment, next: "received" })).toBeTruthy();
    expect(await advanceDispatch(db, "warehouse", { ...shipment, next: "ready_for_batch" })).toBeNull();
    expect((await getCustomerOrder(db, "buyer", id))?.payments.map((payment) => payment.kind)).toEqual(["deposit", "balance"]);
    expect(await submitSitesProof(db, "buyer", { ...proof, paymentId: id + "-2" })).toBeNull();
    expect(await submitSitesProof(db, "buyer", { ...proof, paymentId: id + "-2", hash: "three", key: "key-three" })).toBeTruthy();
    expect(await reviewSitesPayment(db, "finance", { ...review, paymentId: id + "-2", amount: 954800 })).toEqual({ state: "approved" });
    expect((await getCustomerOrder(db, "buyer", id))?.order.payment_state).toBe("fully_paid");
    expect(await advanceDispatch(db, "warehouse", { ...shipment, next: "ready_for_batch" })).toBeTruthy();
    expect(await listDispatchWork(db, "factory")).toHaveLength(1);
    expect(() => sql.exec("DELETE FROM sites_payment_audit")).toThrow("append_only");

    for (let index = 0; index < 25; index += 1) {
      expect(await createSitesOrder(db, "buyer", `page-${index}`, input)).toBeTruthy();
    }
    expect(await createSitesOrder(db, "buyer2", "different-owner", input)).toBeTruthy();
    const firstPage = await listCustomerOrders(db, "buyer");
    const secondPage = await listCustomerOrders(db, "buyer", 2);
    expect(firstPage.orders).toHaveLength(25);
    expect(firstPage.hasNext).toBe(true);
    expect(secondPage.orders).toHaveLength(1);
    expect(secondPage.hasNext).toBe(false);
    expect(new Set([...firstPage.orders, ...secondPage.orders].map((order) => order.id)).size).toBe(26);
  } finally {
    sql.close();
  }
});
