import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { attachCatalogMedia, listAdminCatalog, saveAdminSku } from "@/lib/sites-backend/catalog-admin";
import { answerCatalogQuote, createCatalogQuote, listCatalogQuotes } from "@/lib/sites-backend/catalog-quotes";
import { listSupportThreads, postSupportMessage, readSupportThread } from "@/lib/sites-backend/support";
import { createCatalog } from "@/lib/sites-backend/catalog";

it("filters published catalog items and returns only public fields", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    for (const migration of ["001_accounts", "002_catalog", "003_account_admin", "010_catalog_pdf", "011_catalog_quotes", "012_support_messages"]) {
      sqlite.exec(readFileSync(new URL(`../../../../drizzle/${migration}.sql`, import.meta.url), "utf8"));
    }
    sqlite.exec(`
      INSERT INTO sites_accounts (user_id, role) VALUES ('staff', 'admin'), ('buyer', 'customer'), ('second', 'customer'), ('cs', 'cs');
      UPDATE sites_accounts SET changed_by='staff',assigned_countries='["VN"]' WHERE user_id='cs';
      INSERT INTO sites_factories (id, code, name, published) VALUES
        ('f1', 'visible', '{"en":"Visible"}', 1), ('f2', 'hidden', '{"en":"Hidden"}', 0);
      INSERT INTO sites_products (id, factory_id, name, category, published) VALUES
        ('p1', 'f1', '{"en":"Curtain"}', 'curtain', 1), ('p2', 'f1', '{}', 'sheer', 0),
        ('p3', 'f2', '{}', 'sofa', 1);
      INSERT INTO sites_skus (id, product_id, sku_code, sell_price_cents, unit, moq, published) VALUES
        ('s1', 'p1', 'C1', 1299, 'm', 10, 1), ('s2', 'p1', 'C2', 2300, 'm', 10, 0),
        ('s3', 'p2', 'H1', 1000, 'm', 10, 1), ('s4', 'p3', 'H2', 1000, 'm', 10, 1);
    `);
    const db: Parameters<typeof createCatalog>[0] = {
      prepare(sql) {
        const statement = sqlite.prepare(sql);
        let values: (string | number)[] = [];
        return {
          bind(...parameters) { values = parameters; return this; },
          async first<T>() { return (statement.get(...values) as T | undefined) ?? null; },
          async all<T>() { return { results: statement.all(...values) as T[] }; },
        };
      },
    };
    const catalog = createCatalog(db);
    expect(await listAdminCatalog(db, "buyer")).toEqual({ factories: [], skus: [] });
    expect(await attachCatalogMedia(db, "buyer", "s1", "no.pdf", true)).toBeNull();
    expect(await attachCatalogMedia(db, "staff", "s3", "draft.pdf", true)).toEqual({ id: "p2" });
    expect(await catalog.getProductCatalogKey("p2")).toBeNull();
    expect(await attachCatalogMedia(db, "staff", "s1", "sample.pdf", true)).toEqual({ id: "p1" });
    expect(await catalog.getProductCatalogKey("p1")).toBe("sample.pdf");
    expect(await attachCatalogMedia(db, "staff", "s1", "sample.png", false)).toEqual({ id: "s1" });
    expect((await catalog.getSku("s1"))?.images).toEqual(["/api/sites/catalog-media/sample.png"]);
    expect(await catalog.listFactories("curtain")).toMatchObject([{ code: "visible" }]);
    expect(await catalog.listFactories("sheer")).toEqual([]);
    expect(await catalog.getFactory("hidden")).toBeNull();
    expect(await catalog.getFactory("' OR 1=1 --")).toBeNull();
    expect(await catalog.getSku("s3")).toBeNull();
    expect(await catalog.getSku("s4")).toBeNull();
    const skus = await catalog.productSkus("p1");
    expect(skus).toMatchObject([{ id: "s1", sell_price_usd: 12.99, product_name: { en: "Curtain" } }]);
    expect(skus[0]).not.toHaveProperty("sell_price_cents");
    expect(await catalog.factorySkus("visible")).toEqual(skus);
    const adminDb = { ...db, async batch() { throw new Error("Unexpected batch"); } };
    const variant = await saveAdminSku(adminDb, "staff", {
      id:"", productId:"p1", factory:"", code:"C3", names:"{}", category:"", cents:0,
      moq:10, unit:"meter", published:1,
    });
    expect(variant).toBeTruthy();
    expect((await catalog.getSku(variant ?? ""))?.product_id).toBe("p1");
    expect(await catalog.getProductCatalogKey("p1")).toBe("sample.pdf");
    const request = { sku: "s1", country: "ID", quantity: 10, note: "Example" };
    expect(await createCatalogQuote(db, "buyer", { ...request, quantity: 9 })).toBeNull();
    const quote = await createCatalogQuote(db, "buyer", request);
    expect(quote?.id).toBeTruthy();
    expect(await listCatalogQuotes(db, "second")).toEqual([]);
    expect(await listCatalogQuotes(db, "cs")).toEqual([]);
    const answer = { quote: quote?.id ?? "", amount: 120000, reply: "Terms" };
    expect(await answerCatalogQuote(db, "buyer", answer)).toBeNull();
    expect(await answerCatalogQuote(db, "cs", answer)).toBeNull();
    expect(await answerCatalogQuote(db, "staff", answer)).toEqual(quote);
    expect(await answerCatalogQuote(db, "staff", answer)).toBeNull();
    expect(await listCatalogQuotes(db, "buyer")).toMatchObject([{ amount: 120000, reply: "Terms" }]);
    expect(await postSupportMessage(db, "buyer", "buyer", "ID", "Hello")).toBeTruthy();
    expect(await postSupportMessage(db, "second", "buyer", "ID", "Wrong account")).toBeNull();
    expect(await readSupportThread(db, "second", "buyer", "ID")).toEqual([]);
    expect(await listSupportThreads(db, "cs")).toEqual([]);
    expect(await postSupportMessage(db, "cs", "buyer", "ID", "Wrong market")).toBeNull();
    expect(await listSupportThreads(db, "staff")).toHaveLength(1);
    expect(await postSupportMessage(db, "staff", "buyer", "ID", "How can I help?")).toBeTruthy();
    expect(await readSupportThread(db, "buyer", "buyer", "ID")).toMatchObject([
      { body: "Hello", from_staff: 0 }, { body: "How can I help?", from_staff: 1 },
    ]);
  } finally {
    sqlite.close();
  }
});
