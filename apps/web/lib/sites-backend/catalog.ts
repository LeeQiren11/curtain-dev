import { asI18n } from "@/lib/i18n/pick";

export type CatalogStatement = {
  bind(...values: (number | string)[]): CatalogStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
};

export type CatalogDatabase = { prepare(sql: string): CatalogStatement };

type FactoryRow = {
  id: string;
  code: string;
  name: string;
  intro: string | null;
  capacity: string | null;
  certifications: string | null;
  cover_url: string | null;
};

type SkuRow = {
  id: string;
  product_id: string;
  sku_code: string;
  color: string | null;
  width_cm: number | null;
  weight_gsm: number | null;
  images: string;
  sell_price_usd: number;
  unit: string;
  moq: number;
  lead_time_days: number | null;
  product_name: string;
  category: "curtain" | "sheer" | "sofa";
  factory_code: string;
};

function translated(value: string | null) {
  return value === null ? null : asI18n(JSON.parse(value));
}

function factory(row: FactoryRow) {
  return {
    ...row,
    name: translated(row.name),
    intro: translated(row.intro),
    capacity: translated(row.capacity),
    certifications: translated(row.certifications),
  };
}

function sku(row: SkuRow) {
  const images: unknown = JSON.parse(row.images);
  return {
    ...row,
    product_name: translated(row.product_name),
    color: translated(row.color),
    images: Array.isArray(images) ? images.filter((image): image is string => typeof image === "string") : [],
  };
}

export function createCatalog(db: CatalogDatabase) {
  return {
    async listFactories(category?: string, limit = -1) {
      const { results } = await db.prepare(`
        SELECT f.* FROM sites_public_factories f
        WHERE ? = '' OR EXISTS (
          SELECT 1 FROM sites_public_skus s
          WHERE s.factory_code = f.code AND s.category = ?
        )
        ORDER BY f.code LIMIT ?
      `).bind(category ?? "", category ?? "", limit).all<FactoryRow>();
      return results.map(factory);
    },
    async getFactory(code: string) {
      const row = await db.prepare("SELECT * FROM sites_public_factories WHERE code = ?").bind(code).first<FactoryRow>();
      return row ? factory(row) : null;
    },
    async listSkus(ids: string[]) {
      if (!ids.length) return [];
      const placeholders = ids.map(() => "?").join(",");
      const { results } = await db.prepare(
        `SELECT * FROM sites_public_skus WHERE id IN (${placeholders})`,
      ).bind(...ids).all<SkuRow>();
      return results.map(sku);
    },
    async getSku(id: string) {
      const row = await db.prepare("SELECT * FROM sites_public_skus WHERE id = ?").bind(id).first<SkuRow>();
      return row ? sku(row) : null;
    },
    async factorySkus(code: string) {
      const { results } = await db.prepare(
        "SELECT * FROM sites_public_skus WHERE factory_code = ? ORDER BY sku_code, id",
      ).bind(code).all<SkuRow>();
      return results.map(sku);
    },
    async getProductCatalogKey(id: string) {
      const row = await db.prepare(`SELECT p.catalog_key FROM sites_products p
        WHERE p.id=? AND EXISTS (SELECT 1 FROM sites_public_skus s WHERE s.product_id=p.id)`)
        .bind(id).first<{ catalog_key: string | null }>();
      return row?.catalog_key ?? null;
    },
    async productSkus(id: string) {
      const { results } = await db.prepare(
        "SELECT * FROM sites_public_skus WHERE product_id = ? ORDER BY sku_code, id",
      ).bind(id).all<SkuRow>();
      return results.map(sku);
    },
  };
}
