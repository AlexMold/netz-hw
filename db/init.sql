-- Assumption: minimal pre-feature orders table. The assessment provides only
-- these columns; the full schema arrives as migrations in Part 2.
CREATE TABLE IF NOT EXISTS orders (
  id          TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  status      TEXT NOT NULL
);

-- Tenant-scoped listing index: merchant first, every query is scoped.
CREATE INDEX IF NOT EXISTS orders_merchant_status_idx ON orders (merchant_id, status);

-- Seed: two merchants so tenant isolation is demonstrable locally.
INSERT INTO orders (id, merchant_id, total_cents, status) VALUES
  ('o-1', 'm-1', 1200, 'paid'),
  ('o-2', 'm-1', 3400, 'pending'),
  ('o-3', 'm-2', 9900, 'paid')
ON CONFLICT (id) DO NOTHING;
