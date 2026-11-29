CREATE TABLE sites_factories (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (json_valid(name)),
  intro TEXT CHECK (json_valid(intro)),
  capacity TEXT CHECK (json_valid(capacity)),
  certifications TEXT CHECK (json_valid(certifications)),
  cover_url TEXT,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE sites_products (
  id TEXT PRIMARY KEY NOT NULL,
  factory_id TEXT NOT NULL REFERENCES sites_factories(id),
  name TEXT NOT NULL CHECK (json_valid(name)),
  category TEXT NOT NULL CHECK (category IN ('curtain', 'sheer', 'sofa')),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE sites_skus (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES sites_products(id),
  sku_code TEXT NOT NULL,
  color TEXT CHECK (json_valid(color)),
  width_cm REAL CHECK (width_cm > 0),
  weight_gsm REAL CHECK (weight_gsm > 0),
  images TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(images)),
  sell_price_cents INTEGER NOT NULL CHECK (sell_price_cents >= 0),
  unit TEXT NOT NULL,
  moq INTEGER NOT NULL CHECK (moq > 0),
  lead_time_days INTEGER CHECK (lead_time_days >= 0),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  UNIQUE (product_id, sku_code)
);
--> statement-breakpoint
CREATE INDEX sites_products_factory ON sites_products(factory_id);
--> statement-breakpoint
CREATE INDEX sites_skus_product ON sites_skus(product_id);
--> statement-breakpoint
CREATE VIEW sites_public_factories AS
SELECT id, code, name, intro, capacity, certifications, cover_url
FROM sites_factories WHERE published = 1;
--> statement-breakpoint
CREATE VIEW sites_public_skus AS
SELECT s.id, p.id AS product_id, s.sku_code, s.color, s.width_cm, s.weight_gsm,
  s.images, s.sell_price_cents / 100.0 AS sell_price_usd, s.unit, s.moq,
  s.lead_time_days, p.name AS product_name, p.category, f.code AS factory_code
FROM sites_skus s JOIN sites_products p ON p.id = s.product_id
JOIN sites_factories f ON f.id = p.factory_id
WHERE s.published = 1 AND p.published = 1 AND f.published = 1;
