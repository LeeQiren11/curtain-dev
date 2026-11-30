CREATE TABLE sites_support_messages (
  id INTEGER PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES sites_accounts(user_id),
  country_code TEXT NOT NULL CHECK (country_code IN ('ID','VN')),
  author_id TEXT NOT NULL REFERENCES sites_accounts(user_id),
  from_staff INTEGER NOT NULL CHECK (from_staff IN (0,1)),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX sites_support_messages_thread ON sites_support_messages(customer_id,country_code,id);
