-- Offer catalog seed (D010/D019): one offer per type per merchant, demo
-- params. Requires 002_expand.sql (cancellation_offers table). Idempotent.
INSERT INTO cancellation_offers (id, merchant_id, type, params, is_active, priority) VALUES
  ('offer-pause-m1',     'm-1', 'pause',     '{"days": 30}',                    true, 1),
  ('offer-downgrade-m1', 'm-1', 'downgrade', '{"target_plan_id": "p-1-basic"}', true, 2),
  ('offer-discount-m1',  'm-1', 'discount',  '{"percent": 20, "cycles": 1}',    true, 3)
ON CONFLICT (id) DO NOTHING;
