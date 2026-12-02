-- Pre-feature schema (documented assumption, D021/D024): representative
-- multi-tenant commerce tables. The live expand/contract runs on top of it.
CREATE TABLE IF NOT EXISTS merchants (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plans (
  id              TEXT PRIMARY KEY,
  merchant_id     TEXT NOT NULL REFERENCES merchants(id),
  name            TEXT NOT NULL,
  price_cents     INTEGER NOT NULL,
  billing_interval TEXT NOT NULL CHECK (billing_interval IN ('month', 'year')),
  is_active       BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS subscribers (
  id          TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  email       TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id                   TEXT PRIMARY KEY,
  merchant_id          TEXT NOT NULL REFERENCES merchants(id),
  subscriber_id        TEXT NOT NULL REFERENCES subscribers(id),
  plan_id              TEXT NOT NULL REFERENCES plans(id),
  status               TEXT NOT NULL CHECK (status IN ('active', 'paused', 'cancelled')),
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end   TIMESTAMPTZ NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Part 1 columns preserved exactly; the dev stand-in (init.sql) is retired.
CREATE TABLE IF NOT EXISTS orders (
  id          TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  status      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS orders_merchant_status_idx ON orders (merchant_id, status);
