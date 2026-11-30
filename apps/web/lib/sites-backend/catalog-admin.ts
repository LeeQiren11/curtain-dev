import type { CatalogDatabase, CatalogStatement } from "./catalog";

export const ADMIN_CATALOG = `EXISTS (
  SELECT 1 FROM sites_accounts WHERE user_id = ? AND role = 'admin' AND is_active = 1
)`;

export type AdminSku = {
  id: string; product_id: string; factory_id: string; sku_code: string; name: string; category: string;
  sell_price_cents: number; moq: number; unit: string; published: number;
  images: string; catalog_key: string | null;
};

export async function listAdminCatalog(db: CatalogDatabase, actor: string) {
  const [factories, skus] = await Promise.all([
    db.prepare(`SELECT id,code FROM sites_factories WHERE ${ADMIN_CATALOG} ORDER BY code`)
      .bind(actor).all<{ id: string; code: string }>(),
    db.prepare(`SELECT s.id,p.id AS product_id,p.factory_id,s.sku_code,p.name,p.category,s.sell_price_cents,s.moq,s.unit,
        MIN(s.published,p.published,f.published) AS published,s.images,p.catalog_key
      FROM sites_skus s JOIN sites_products p ON p.id=s.product_id JOIN sites_factories f ON f.id=p.factory_id
      WHERE ${ADMIN_CATALOG} ORDER BY s.rowid DESC LIMIT 100`).bind(actor).all<AdminSku>(),
  ]);
  return { factories: factories.results, skus: skus.results };
}

export async function saveAdminSku(
  db: CatalogDatabase & { batch(statements: CatalogStatement[]): Promise<unknown> },
  actor: string,
  input: { id: string; productId: string; factory: string; code: string; names: string; category: string; cents: number; moq: number; unit: string; published: number },
) {
  const { id, factory, code, names, category, cents, moq, unit, published } = input;
  if (id) {
    await db.batch([
      db.prepare(`UPDATE sites_products SET factory_id=?, name=?, category=?,
         published=CASE WHEN ?=1 THEN 1 ELSE published END
        WHERE id=(SELECT product_id FROM sites_skus WHERE id=?) AND ${ADMIN_CATALOG}`)
        .bind(factory,names,category,published,id,actor),
      db.prepare(`UPDATE sites_skus SET sku_code=?,moq=?,unit=?,published=?
        WHERE id=? AND ${ADMIN_CATALOG}`).bind(code,moq,unit,published,id,actor),
    ]);
    return (await db.prepare(`SELECT id FROM sites_skus WHERE id=? AND ${ADMIN_CATALOG}`)
      .bind(id,actor).first<{ id: string }>())?.id ?? null;
  }

  if (input.productId) {
    const variant = (await db.prepare(`INSERT INTO sites_skus(id,product_id,sku_code,sell_price_cents,moq,unit,published)
      SELECT ?,p.id,?,?,?,?,? FROM sites_products p WHERE p.id=? AND ${ADMIN_CATALOG} RETURNING id`)
      .bind(crypto.randomUUID(),code,cents,moq,unit,published,input.productId,actor).first<{ id: string }>())?.id ?? null;
    if (variant && published) {
      await db.prepare(`UPDATE sites_products SET published=1 WHERE id=? AND ${ADMIN_CATALOG} RETURNING id`)
        .bind(input.productId,actor).first();
    }
    return variant;
  }
  const product = crypto.randomUUID();
  const sku = crypto.randomUUID();
  await db.batch([
    db.prepare(`INSERT INTO sites_products(id,factory_id,name,category,published)
      SELECT ?,?,?,?,? WHERE ${ADMIN_CATALOG}`).bind(product,factory,names,category,published,actor),
    db.prepare(`INSERT INTO sites_skus(id,product_id,sku_code,sell_price_cents,moq,unit,published)
      SELECT ?,?,?,?,?,?,? WHERE ${ADMIN_CATALOG}`).bind(sku,product,code,cents,moq,unit,published,actor),
  ]);
  return (await db.prepare(`SELECT id FROM sites_skus WHERE id=? AND ${ADMIN_CATALOG}`)
    .bind(sku,actor).first<{ id: string }>())?.id ?? null;
}

export async function attachCatalogMedia(db: CatalogDatabase, actor: string, sku: string, key: string, pdf: boolean) {
  if (pdf) {
    return db.prepare(`UPDATE sites_products SET catalog_key=?
      WHERE id=(SELECT product_id FROM sites_skus WHERE id=?) AND ${ADMIN_CATALOG} RETURNING id`)
      .bind(key,sku,actor).first<{ id: string }>();
  }
  return db.prepare(`UPDATE sites_skus SET images=json_insert(images,'$[#]',?)
    WHERE id=? AND json_array_length(images)<12 AND ${ADMIN_CATALOG} RETURNING id`)
    .bind(`/api/sites/catalog-media/${key}`,sku,actor).first<{ id: string }>();
}
