-- BACKFILL (D021): existing rows get the neutral value before the contract.
-- paused_until stays NULL (= not paused); discount 0 = no discount.
UPDATE subscriptions SET discount_percent = 0 WHERE discount_percent IS NULL;
