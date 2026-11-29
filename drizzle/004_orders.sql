CREATE TABLE sites_market_rates (
  country_code TEXT PRIMARY KEY CHECK (country_code GLOB '[A-Z][A-Z]'),
  currency TEXT NOT NULL CHECK (currency IN ('IDR','VND')),
  units_per_usd INTEGER NOT NULL CHECK (units_per_usd BETWEEN 1 AND 1000000),
  rate_date TEXT NOT NULL CHECK (date(rate_date) IS NOT NULL AND date(rate_date) = rate_date),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1))
);
--> statement-breakpoint
CREATE TABLE sites_orders (
  id TEXT PRIMARY KEY NOT NULL,
  customer_id TEXT NOT NULL REFERENCES sites_accounts(user_id),
  request_id TEXT NOT NULL,
  country_code TEXT NOT NULL REFERENCES sites_market_rates(country_code),
  currency TEXT NOT NULL,
  units_per_usd INTEGER NOT NULL,
  rate_date TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('full','deposit30','deposit50')),
  consignee TEXT NOT NULL CHECK (json_valid(consignee)),
  items TEXT NOT NULL CHECK (json_valid(items) AND json_array_length(items) > 0),
  total_usd_cents INTEGER NOT NULL CHECK (total_usd_cents BETWEEN 1 AND 9000000000),
  total_local INTEGER NOT NULL CHECK (total_local > 0),
  payment_state TEXT NOT NULL DEFAULT 'unpaid',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (customer_id,request_id)
);
--> statement-breakpoint
CREATE TABLE sites_payments (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES sites_orders(id),
  kind TEXT NOT NULL CHECK (kind IN ('full','deposit','balance')),
  due_amount INTEGER NOT NULL CHECK (due_amount > 0),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','submitted','partial','approved','rejected')),
  UNIQUE (order_id,kind)
);
--> statement-breakpoint
CREATE INDEX sites_orders_customer ON sites_orders(customer_id,created_at);
--> statement-breakpoint
CREATE TRIGGER sites_generate_payment AFTER INSERT ON sites_orders
BEGIN
  INSERT INTO sites_payments (id, order_id, kind, due_amount)
  VALUES (NEW.id || '-1', NEW.id, CASE WHEN NEW.plan = 'full' THEN 'full' ELSE 'deposit' END,
    CASE NEW.plan WHEN 'deposit30' THEN max(1, (NEW.total_local * 30 + 50) / 100)
        WHEN 'deposit50' THEN max(1, (NEW.total_local * 50 + 50) / 100)
        ELSE NEW.total_local END);
  INSERT INTO sites_payments (id, order_id, kind, due_amount)
  SELECT NEW.id || '-2', NEW.id, 'balance', NEW.total_local - due_amount
  FROM sites_payments WHERE id = NEW.id || '-1' AND NEW.plan <> 'full';
END;
