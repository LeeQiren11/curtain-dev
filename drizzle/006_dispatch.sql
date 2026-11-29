CREATE TABLE sites_dispatches (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES sites_orders(id),
  factory_id TEXT NOT NULL REFERENCES sites_factories(id),
  items TEXT NOT NULL CHECK (json_valid(items)),
  state TEXT NOT NULL DEFAULT 'dispatched'
    CHECK (state IN ('dispatched','accepted','in_production','shipped_to_warehouse','received','qc_failed','ready_for_batch','batched','closed')),
  carrier TEXT,
  tracking_no TEXT,
  expected_arrival TEXT,
  gross_grams INTEGER,
  volume_cm3 INTEGER,
  actor_id TEXT,
  UNIQUE (order_id,factory_id)
);
--> statement-breakpoint
CREATE INDEX sites_dispatch_factory ON sites_dispatches(factory_id,state);
--> statement-breakpoint
CREATE TABLE sites_dispatch_audit (
  id INTEGER PRIMARY KEY,
  dispatch_id TEXT NOT NULL REFERENCES sites_dispatches(id),
  actor_id TEXT NOT NULL,
  previous_state TEXT NOT NULL,
  new_state TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TRIGGER sites_dispatch_audit_no_update BEFORE UPDATE ON sites_dispatch_audit
BEGIN SELECT RAISE(ABORT, 'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_dispatch_audit_no_delete BEFORE DELETE ON sites_dispatch_audit
BEGIN SELECT RAISE(ABORT, 'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_create_dispatches AFTER UPDATE OF payment_state ON sites_orders
WHEN NEW.payment_state IN ('first_confirmed','fully_paid')
  AND OLD.payment_state NOT IN ('first_confirmed','fully_paid')
BEGIN
  INSERT INTO sites_dispatches (id,order_id,factory_id,items)
  SELECT lower(hex(randomblob(16))), NEW.id, json_extract(line.value,'$.factory_id'),
    json_group_array(json_object('sku_code',json_extract(line.value,'$.sku_code'),'qty',json_extract(line.value,'$.qty')))
  FROM json_each(NEW.items) line
  GROUP BY json_extract(line.value,'$.factory_id')
  ON CONFLICT (order_id,factory_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER sites_dispatch_changed AFTER UPDATE OF state ON sites_dispatches
WHEN OLD.state <> NEW.state
BEGIN
  INSERT INTO sites_dispatch_audit (dispatch_id,actor_id,previous_state,new_state)
  VALUES (NEW.id,NEW.actor_id,OLD.state,NEW.state);
END;
