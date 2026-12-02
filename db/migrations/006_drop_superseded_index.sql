-- migrate: no-transaction
-- D042: drop the superseded index. orders_merchant_status_id_idx has
-- (merchant_id, status) as its prefix, so it serves every access path the
-- old index served; keeping both would only add write cost.
-- Separate file because CONCURRENTLY cannot run inside a transaction block
-- and each such file holds exactly one statement.
DROP INDEX CONCURRENTLY IF EXISTS orders_merchant_status_idx;
