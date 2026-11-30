CREATE TABLE sites_customs_events (
  batch_id TEXT NOT NULL REFERENCES sites_shipment_batches(id),
  node TEXT NOT NULL CHECK (node IN ('pending_export','exported','released','dest_clearing','cleared')),
  actor_id TEXT NOT NULL REFERENCES sites_accounts(user_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (batch_id, node)
);
--> statement-breakpoint
CREATE TRIGGER sites_customs_event_insert BEFORE INSERT ON sites_customs_events
WHEN NOT EXISTS (
  SELECT 1 FROM sites_accounts WHERE user_id=NEW.actor_id AND is_active=1 AND role IN ('warehouse','admin')
) OR NOT EXISTS (
  SELECT 1 FROM sites_shipment_batches b WHERE b.id=NEW.batch_id AND (
    (b.status='export_customs' AND (
      NEW.node='pending_export'
      OR (NEW.node='exported' AND EXISTS (SELECT 1 FROM sites_customs_events WHERE batch_id=b.id AND node='pending_export'))
      OR (NEW.node='released' AND EXISTS (SELECT 1 FROM sites_customs_events WHERE batch_id=b.id AND node='exported'))
    ))
    OR (b.status='dest_customs' AND (
      NEW.node='dest_clearing'
      OR (NEW.node='cleared' AND EXISTS (SELECT 1 FROM sites_customs_events WHERE batch_id=b.id AND node='dest_clearing'))
    ))
  )
)
BEGIN SELECT RAISE(ABORT,'customs_transition_denied'); END;
--> statement-breakpoint
CREATE TRIGGER sites_customs_no_update BEFORE UPDATE ON sites_customs_events
BEGIN SELECT RAISE(ABORT,'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_customs_no_delete BEFORE DELETE ON sites_customs_events
BEGIN SELECT RAISE(ABORT,'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_shipment_customs_gate BEFORE UPDATE OF status ON sites_shipment_batches
WHEN (OLD.status='export_customs' AND NEW.status='in_transit'
  AND NOT EXISTS (SELECT 1 FROM sites_customs_events WHERE batch_id=OLD.id AND node='released'))
  OR (OLD.status='dest_customs' AND NEW.status='delivered'
  AND NOT EXISTS (SELECT 1 FROM sites_customs_events WHERE batch_id=OLD.id AND node='cleared'))
BEGIN SELECT RAISE(ABORT,'customs_transition_denied'); END;
