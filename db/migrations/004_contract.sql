-- CONTRACT (D021): tighten after backfill + code switch. The DEFAULT keeps
-- old-code INSERTs (which omit discount_percent) working — the rollback-safe
-- property: rolling the app back does NOT break the database for old code.
ALTER TABLE subscriptions ALTER COLUMN discount_percent SET DEFAULT 0;
ALTER TABLE subscriptions ALTER COLUMN discount_percent SET NOT NULL;
