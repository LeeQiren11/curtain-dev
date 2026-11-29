ALTER TABLE sites_market_rates ADD COLUMN actor_id TEXT;
--> statement-breakpoint
ALTER TABLE sites_collection_accounts ADD COLUMN actor_id TEXT;
--> statement-breakpoint
CREATE TABLE sites_market_audit (
  id INTEGER PRIMARY KEY,
  actor_id TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_fields TEXT,
  new_fields TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TRIGGER sites_market_audit_no_update BEFORE UPDATE ON sites_market_audit
BEGIN SELECT RAISE(ABORT,'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_market_audit_no_delete BEFORE DELETE ON sites_market_audit
BEGIN SELECT RAISE(ABORT,'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_market_rate_created AFTER INSERT ON sites_market_rates
WHEN NEW.actor_id IS NOT NULL
BEGIN
  INSERT INTO sites_market_audit (actor_id,entity,entity_id,new_fields)
  VALUES (NEW.actor_id,'market',NEW.country_code,json_object('currency',NEW.currency,
    'rate',NEW.units_per_usd,'date',NEW.rate_date,'enabled',NEW.enabled));
END;
--> statement-breakpoint
CREATE TRIGGER sites_market_rate_updated AFTER UPDATE ON sites_market_rates
BEGIN
  INSERT INTO sites_market_audit (actor_id,entity,entity_id,old_fields,new_fields)
  VALUES (NEW.actor_id,'market',NEW.country_code,
    json_object('currency',OLD.currency,'rate',OLD.units_per_usd,'date',OLD.rate_date,'enabled',OLD.enabled),
    json_object('currency',NEW.currency,'rate',NEW.units_per_usd,'date',NEW.rate_date,'enabled',NEW.enabled));
END;
--> statement-breakpoint
CREATE TRIGGER sites_collection_created AFTER INSERT ON sites_collection_accounts
WHEN NEW.actor_id IS NOT NULL
BEGIN
  INSERT INTO sites_market_audit (actor_id,entity,entity_id,new_fields)
  VALUES (NEW.actor_id,'collection',NEW.id,json_object('country',NEW.country_code,
    'label',NEW.label,'enabled',NEW.enabled));
END;
--> statement-breakpoint
CREATE TRIGGER sites_collection_updated AFTER UPDATE ON sites_collection_accounts
BEGIN
  INSERT INTO sites_market_audit (actor_id,entity,entity_id,old_fields,new_fields)
  VALUES (NEW.actor_id,'collection',NEW.id,
    json_object('country',OLD.country_code,'label',OLD.label,'enabled',OLD.enabled),
    json_object('country',NEW.country_code,'label',NEW.label,'enabled',NEW.enabled));
END;
