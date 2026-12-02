-- EXPAND (D021): additive only, no downtime. New tables + nullable columns;
-- old code keeps working unchanged (it never references the new objects).
CREATE TABLE IF NOT EXISTS cancellation_offers (
  id          TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  type        TEXT NOT NULL CHECK (type IN ('pause', 'downgrade', 'discount')),
  params      JSONB NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  priority    INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, type)
);

CREATE TABLE IF NOT EXISTS cancellation_attempts (
  id                TEXT PRIMARY KEY,
  merchant_id       TEXT NOT NULL REFERENCES merchants(id),
  subscriber_id     TEXT NOT NULL REFERENCES subscribers(id),
  subscription_id   TEXT NOT NULL REFERENCES subscriptions(id),
  idempotency_key   TEXT,
  status            TEXT NOT NULL CHECK (status IN ('started', 'offer_accepted', 'confirmed', 'abandoned')),
  accepted_offer_id TEXT REFERENCES cancellation_offers(id),
  outcome           JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at      TIMESTAMPTZ,
  -- NULLs are distinct in Postgres: many keyless (started) attempts allowed,
  -- one row per (merchant, key) once a key is claimed (D020).
  UNIQUE (merchant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS attempts_subscription_idx
  ON cancellation_attempts (merchant_id, subscription_id);

ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS paused_until TIMESTAMPTZ;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS discount_percent INTEGER;
