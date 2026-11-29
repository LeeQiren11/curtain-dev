import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createCatalog } from "@/lib/sites-backend/catalog";

it("filters published catalog items and returns only public fields", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(readFileSync(new URL("../../../../drizzle/002_catalog.sql", import.meta.url), "utf8"));
    sqlite.exec(`
      INSERT INTO sites_factories (id, code, name, published) VALUES
        ('f1', 'visible', '{"en":"Visible"}', 1), ('f2', 'hidden', '{"en":"Hidden"}', 0);
      INSERT INTO sites_products (id, factory_id, name, category, published) VALUES
        ('p1', 'f1', '{"en":"Curtain"}', 'curtain', 1), ('p2', 'f1', '{}', 'sheer', 0),
        ('p3', 'f2', '{}', 'sofa', 1);
      INSERT INTO sites_skus (id, product_id, sku_code, sell_price_cents, unit, moq, published) VALUES
        ('s1', 'p1', 'C1', 1299, 'm', 10, 1), ('s2', 'p1', 'C2', 2300, 'm', 10, 0),
        ('s3', 'p2', 'H1', 1000, 'm', 10, 1), ('s4', 'p3', 'H2', 1000, 'm', 10, 1);
    `);
    const catalog = createCatalog({
      prepare(sql) {
        const statement = sqlite.prepare(sql);
        let values: (string | number)[] = [];
        return {
          bind(...parameters) { values = parameters; return this; },
          async first<T>() { return (statement.get(...values) as T | undefined) ?? null; },
          async all<T>() { return { results: statement.all(...values) as T[] }; },
        };
      },
    });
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
  } finally {
    sqlite.close();
  }
});
