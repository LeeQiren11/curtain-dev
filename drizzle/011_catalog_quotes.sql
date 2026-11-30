CREATE TABLE sites_catalog_quotes (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES sites_accounts(user_id),
  sku_id TEXT NOT NULL REFERENCES sites_skus(id),
  country_code TEXT NOT NULL CHECK (country_code IN ('ID','VN')),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  note TEXT NOT NULL CHECK (length(note) <= 1000),
  amount INTEGER CHECK (amount BETWEEN 1 AND 900000000000),
  reply TEXT CHECK (length(reply) <= 2000),
  quoted_by TEXT REFERENCES sites_accounts(user_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX sites_catalog_quotes_customer ON sites_catalog_quotes(customer_id, created_at);
