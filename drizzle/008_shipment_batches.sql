CREATE TABLE sites_shipment_batches (
  id TEXT PRIMARY KEY NOT NULL,
  batch_no TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL CHECK (mode IN ('sea_lcl','sea_fcl','air','road')),
  dest_country TEXT NOT NULL REFERENCES sites_market_rates(country_code),
  status TEXT NOT NULL DEFAULT 'packing'
    CHECK (status IN ('packing','gps_attached','export_customs','in_transit','dest_customs','delivered')),
  actor_id TEXT NOT NULL REFERENCES sites_accounts(user_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE sites_shipment_parcels (
  id TEXT PRIMARY KEY NOT NULL,
  batch_id TEXT NOT NULL REFERENCES sites_shipment_batches(id),
  dispatch_id TEXT NOT NULL UNIQUE REFERENCES sites_dispatches(id),
  label_no TEXT NOT NULL UNIQUE,
  gps_tag TEXT UNIQUE CHECK (gps_tag IS NULL OR length(trim(gps_tag)) BETWEEN 1 AND 128)
);
--> statement-breakpoint
CREATE INDEX sites_shipment_parcels_batch ON sites_shipment_parcels(batch_id);
--> statement-breakpoint
CREATE TABLE sites_shipment_events (
  id INTEGER PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES sites_shipment_batches(id),
  actor_id TEXT NOT NULL REFERENCES sites_accounts(user_id),
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TRIGGER sites_shipment_events_no_update BEFORE UPDATE ON sites_shipment_events
BEGIN SELECT RAISE(ABORT,'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_events_no_delete BEFORE DELETE ON sites_shipment_events
BEGIN SELECT RAISE(ABORT,'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_batch_insert BEFORE INSERT ON sites_shipment_batches
WHEN NEW.status <> 'packing' OR NOT EXISTS (
  SELECT 1 FROM sites_accounts WHERE user_id=NEW.actor_id AND is_active=1 AND role IN ('warehouse','admin')
)
BEGIN SELECT RAISE(ABORT,'shipment_forbidden'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_parcel_insert BEFORE INSERT ON sites_shipment_parcels
WHEN NOT EXISTS (
  SELECT 1 FROM sites_shipment_batches b
  JOIN sites_dispatches d ON d.id=NEW.dispatch_id
  JOIN sites_orders o ON o.id=d.order_id
  WHERE b.id=NEW.batch_id AND b.status='packing'
    AND o.country_code=b.dest_country AND o.payment_state='fully_paid' AND d.state='ready_for_batch'
)
BEGIN SELECT RAISE(ABORT,'dispatch_not_ready'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_mark_batched AFTER INSERT ON sites_shipment_parcels
BEGIN
  UPDATE sites_dispatches SET state='batched',actor_id=(
    SELECT actor_id FROM sites_shipment_batches WHERE id=NEW.batch_id
  ) WHERE id=NEW.dispatch_id;
END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_parcel_update BEFORE UPDATE ON sites_shipment_parcels
WHEN OLD.id IS NOT NEW.id OR OLD.batch_id IS NOT NEW.batch_id
  OR OLD.dispatch_id IS NOT NEW.dispatch_id OR OLD.label_no IS NOT NEW.label_no
  OR (SELECT status FROM sites_shipment_batches WHERE id=OLD.batch_id) <> 'packing'
BEGIN SELECT RAISE(ABORT,'shipment_parcel_locked'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_parcel_no_delete BEFORE DELETE ON sites_shipment_parcels
BEGIN SELECT RAISE(ABORT,'shipment_parcel_locked'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_batch_transition BEFORE UPDATE OF status ON sites_shipment_batches
WHEN OLD.status <> NEW.status AND (
  NOT EXISTS (
    SELECT 1 FROM sites_accounts WHERE user_id=NEW.actor_id AND is_active=1 AND role IN ('warehouse','admin')
  )
  OR NOT (
    (OLD.status='packing' AND NEW.status='gps_attached'
      AND EXISTS (SELECT 1 FROM sites_shipment_parcels WHERE batch_id=OLD.id)
      AND NOT EXISTS (SELECT 1 FROM sites_shipment_parcels WHERE batch_id=OLD.id AND gps_tag IS NULL))
    OR (OLD.status='gps_attached' AND NEW.status='export_customs')
    OR (OLD.status='export_customs' AND NEW.status='in_transit')
    OR (OLD.status='in_transit' AND NEW.status='dest_customs')
    OR (OLD.status='dest_customs' AND NEW.status='delivered')
  )
)
BEGIN SELECT RAISE(ABORT,'shipment_transition_denied'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_audit_status AFTER UPDATE OF status ON sites_shipment_batches
WHEN OLD.status <> NEW.status
BEGIN
  INSERT INTO sites_shipment_events(batch_id,actor_id,status) VALUES (NEW.id,NEW.actor_id,NEW.status);
END;
