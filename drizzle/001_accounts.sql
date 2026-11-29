CREATE TABLE sites_accounts (
  user_id TEXT PRIMARY KEY NOT NULL,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer','factory','warehouse','finance','cs','cs_lead','admin')),
  factory_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  CHECK ((role = 'factory' AND factory_id IS NOT NULL AND length(trim(factory_id)) > 0)
      OR (role <> 'factory' AND factory_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE sites_cs_countries (
  user_id TEXT NOT NULL REFERENCES sites_accounts(user_id) ON DELETE CASCADE,
  country_code TEXT NOT NULL CHECK (country_code GLOB '[A-Z][A-Z]'),
  PRIMARY KEY (user_id, country_code)
);
--> statement-breakpoint
CREATE TABLE sites_role_audit (
  id INTEGER PRIMARY KEY,
  actor_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  old_role TEXT NOT NULL,
  new_role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TRIGGER sites_role_audit_no_update BEFORE UPDATE ON sites_role_audit
BEGIN SELECT RAISE(ABORT, 'append_only'); END;
--> statement-breakpoint
CREATE TRIGGER sites_role_audit_no_delete BEFORE DELETE ON sites_role_audit
BEGIN SELECT RAISE(ABORT, 'append_only'); END;
