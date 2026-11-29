ALTER TABLE sites_accounts ADD COLUMN changed_by TEXT;
--> statement-breakpoint
ALTER TABLE sites_role_audit ADD COLUMN old_active INTEGER;
--> statement-breakpoint
ALTER TABLE sites_role_audit ADD COLUMN new_active INTEGER;
--> statement-breakpoint
ALTER TABLE sites_role_audit ADD COLUMN old_factory_id TEXT;
--> statement-breakpoint
ALTER TABLE sites_role_audit ADD COLUMN new_factory_id TEXT;
--> statement-breakpoint
ALTER TABLE sites_role_audit ADD COLUMN old_countries TEXT;
--> statement-breakpoint
ALTER TABLE sites_role_audit ADD COLUMN new_countries TEXT;
--> statement-breakpoint
ALTER TABLE sites_accounts ADD COLUMN assigned_countries TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(assigned_countries) AND json_type(assigned_countries) = 'array');
--> statement-breakpoint
CREATE TRIGGER sites_accounts_audit_scope
AFTER UPDATE OF role, is_active, factory_id, assigned_countries ON sites_accounts
WHEN OLD.role IS NOT NEW.role OR OLD.is_active IS NOT NEW.is_active
  OR OLD.factory_id IS NOT NEW.factory_id OR OLD.assigned_countries IS NOT NEW.assigned_countries
BEGIN
  INSERT INTO sites_role_audit (
    actor_id, subject_id, old_role, new_role, old_active, new_active,
    old_factory_id, new_factory_id, old_countries, new_countries
  ) VALUES (
    NEW.changed_by, NEW.user_id, OLD.role, NEW.role, OLD.is_active, NEW.is_active,
    OLD.factory_id, NEW.factory_id, OLD.assigned_countries, NEW.assigned_countries
  );
END;
