-- Dev seed (NOT a migration): two merchants, plans, subscribers, active
-- subscriptions, and the Part 1 orders. Idempotent (ON CONFLICT DO NOTHING).
-- sub-1 has 40 days tenure (offer-eligible), sub-2 has 10 days (ineligible)
-- — demo boundary data for the eligibility rules (D019).
INSERT INTO merchants (id, name) VALUES
  ('m-1', 'Demo Merchant One'),
  ('m-2', 'Demo Merchant Two')
ON CONFLICT (id) DO NOTHING;

INSERT INTO plans (id, merchant_id, name, price_cents, billing_interval) VALUES
  ('p-1-basic', 'm-1', 'Basic', 2500, 'month'),
  ('p-1-pro',   'm-1', 'Pro',   5000, 'month'),
  ('p-2-basic', 'm-2', 'Basic', 3000, 'month')
ON CONFLICT (id) DO NOTHING;

INSERT INTO subscribers (id, merchant_id, email) VALUES
  ('s-1', 'm-1', 'subscriber-one@example.test'),
  ('s-2', 'm-2', 'subscriber-two@example.test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO subscriptions (id, merchant_id, subscriber_id, plan_id, status, current_period_start, current_period_end, created_at) VALUES
  ('sub-1', 'm-1', 's-1', 'p-1-pro',   'active', now() - interval '40 days', now() + interval '20 days', now() - interval '40 days'),
  ('sub-2', 'm-2', 's-2', 'p-2-basic', 'active', now() - interval '10 days', now() + interval '20 days', now() - interval '10 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO orders (id, merchant_id, total_cents, status) VALUES
  ('o-1', 'm-1', 1200, 'paid'),
  ('o-2', 'm-1', 3400, 'pending'),
  ('o-3', 'm-2', 9900, 'paid')
ON CONFLICT (id) DO NOTHING;
