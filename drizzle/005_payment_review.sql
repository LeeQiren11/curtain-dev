CREATE TABLE sites_collection_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  country_code TEXT NOT NULL REFERENCES sites_market_rates(country_code),
  label TEXT NOT NULL,
  account_name TEXT NOT NULL,
  account_no TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1))
);
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN received_amount INTEGER NOT NULL DEFAULT 0
  CHECK (received_amount >= 0);
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN proof_hash TEXT;
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN proof_key TEXT;
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN account_snapshot TEXT;
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN actor_id TEXT;
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN finance_amount INTEGER;
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN finance_reviewer TEXT;
--> statement-breakpoint
ALTER TABLE sites_payments ADD COLUMN review_note TEXT;
--> statement-breakpoint
CREATE TABLE sites_proof_history (
  sha256 TEXT PRIMARY KEY NOT NULL,
  payment_id TEXT NOT NULL REFERENCES sites_payments(id),
  key TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE sites_payment_audit (
  id INTEGER PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES sites_payments(id),
  actor_id TEXT NOT NULL,
  old_state TEXT NOT NULL,
  new_state TEXT NOT NULL,
  received_amount INTEGER NOT NULL,
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TRIGGER sites_payment_audit_no_update BEFORE UPDATE ON sites_payment_audit
BEGIN SELECT RAISE(ABORT, 'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_payment_audit_no_delete BEFORE DELETE ON sites_payment_audit
BEGIN SELECT RAISE(ABORT, 'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_retain_proof AFTER UPDATE OF proof_hash ON sites_payments
WHEN NEW.proof_hash IS NOT NULL AND NEW.proof_hash IS NOT OLD.proof_hash
BEGIN
  INSERT INTO sites_proof_history (sha256,payment_id,key)
  VALUES (NEW.proof_hash,NEW.id,NEW.proof_key);
END;
--> statement-breakpoint
CREATE TRIGGER sites_audit_payment AFTER UPDATE ON sites_payments
WHEN OLD.state IS NOT NEW.state OR OLD.finance_reviewer IS NOT NEW.finance_reviewer
BEGIN
  INSERT INTO sites_payment_audit (payment_id,actor_id,old_state,new_state,received_amount,review_note)
  VALUES (NEW.id,NEW.actor_id,OLD.state,NEW.state,NEW.received_amount,NEW.review_note);
  UPDATE sites_orders SET payment_state = CASE
    WHEN NEW.state = 'approved' AND NEW.kind IN ('full','balance') THEN 'fully_paid'
    WHEN NEW.state = 'approved' THEN 'first_confirmed'
    WHEN NEW.state = 'submitted' AND NEW.kind = 'balance' THEN 'balance_review'
    WHEN NEW.state = 'submitted' THEN 'first_review'
    WHEN NEW.state IN ('partial','rejected') AND NEW.kind = 'balance' THEN 'first_confirmed'
    WHEN NEW.state IN ('partial','rejected') THEN 'unpaid'
    ELSE payment_state END
  WHERE id = NEW.order_id;
END;
