# Live expand/contract migration — ordered steps and evidence

## Ordered steps (D021)

| Step | File / action | What happens | Why safe |
|---|---|---|---|
| 0 | `001_init.sql` | Pre-feature schema: merchants, plans, subscribers, subscriptions, orders (documented assumption) | Baseline; the Part 1 stand-in (init.sql) is retired |
| 1 | `002_expand.sql` | EXPAND: cancellation_offers + cancellation_attempts tables; nullable `paused_until`, `discount_percent` on subscriptions | Additive only; old code never references the new objects; nullable columns need no rewrite |
| 2 | `003_backfill.sql` | BACKFILL: `discount_percent = 0` where NULL | Neutral value; `paused_until` stays NULL (= not paused) |
| 3 | code switch (deploy) | The deployed app code starts reading/writing the new columns (`src/services/cancellation.ts` + repositories) | Between backfill and contract: every row already has a value |
| 4 | `004_contract.sql` | CONTRACT: `discount_percent SET DEFAULT 0` + `SET NOT NULL` | Tightening after backfill; the DEFAULT keeps old-code INSERTs working |
| 5 | `005_orders_covering_index.sql` | Post-feature: `CREATE INDEX CONCURRENTLY orders_merchant_status_id_idx (merchant_id, status, id)` | No write lock; serves the listing's predicate **and** its `ORDER BY id` (D042) |
| 6 | `006_drop_superseded_index.sql` | `DROP INDEX CONCURRENTLY orders_merchant_status_idx` | Its prefix is covered by the new index; keeping both only adds write cost |

Run: `npm run db:migrate` (ordered, tracked in `schema_migrations`, one
transaction per file, re-run is a no-op). The dev compose stack migrates and
seeds automatically on start — a documented dev convenience; production
would run migrations as a separate deploy step and never auto-seed.

Because the dev stack applies all six files on start, the ordered
expand → backfill → switch → contract sequence under traffic is exercised
by `scripts/live-migration-demo.ts` (evidence below), not by compose
startup itself.

### Concurrent index steps (D042)

`CREATE/DROP INDEX CONCURRENTLY` cannot run inside a transaction block, and
node-pg sends multi-statement text as one implicit transaction. So 005/006
carry a first-line `-- migrate: no-transaction` directive, hold exactly one
statement each, and the runner skips BEGIN/COMMIT/ROLLBACK for them
(`scripts/migrate.ts`, pinned by tests). Every other file keeps its
transaction.

Known limit: a failed CONCURRENTLY build leaves an INVALID index, and
`IF NOT EXISTS` will not replace it. Recovery:
`DROP INDEX CONCURRENTLY orders_merchant_status_id_idx;` then re-run
`npm run db:migrate`.

Measured effect (200k rows inside a rolled-back transaction): before, the
planner walked `orders_pkey` (dense predicate: 694 rows removed, 0.086 ms; a
selective predicate with a poor estimate: **200,002 rows removed, 15.3 ms**)
or sorted after the two-column index (0.038 ms). After: one index scan, no
Sort, no Filter — dense **0.051 ms**, selective **0.021 ms**. Plans:
[technical-questions.md](technical-questions.md).

## Rollback story (the Part 6 property)

If the app must roll back to the pre-feature version AFTER the contract:
old code inserts subscriptions without `discount_percent` — the DEFAULT 0
fills it, so the database does not break for old code. No reverse migration
is needed for the rollback itself; the column stays, harmless. The unsafe
pattern (adding a NOT NULL column without a DEFAULT in one step) is exactly
what this ordering avoids.

## Premise vs performed work (FPF A.7)

The assessment's "the table is in use" is a **constructed premise**: seeded
subscriptions plus simulated concurrent traffic from
`scripts/live-migration-demo.ts`. It is not production traffic. The demo
resets the feature schema on the DEV database and replays the migration
under load; never run it against production.

## Demo evidence (performed work)

Command: `npm run demo:live-migration` · 2026-12-02 ≈ 12:35 UTC ·
local Docker Postgres 16 (compose stack), seeded `sub-1`, traffic loop
~15 ms interval (old-code-shaped SELECT + UPDATE, never referencing the new
columns), runner via tsx on the host.

```
step 002_expand.sql:   traffic so far  2 reads /  1 writes / 0 errors
step 003_backfill.sql: traffic so far 19 reads / 19 writes / 0 errors
step 004_contract.sql: traffic so far 36 reads / 36 writes / 0 errors
{"reads":52,"writes":52,"errors":0,"old_code_insert_default_ok":true}
```

Zero request errors across expand → backfill → contract; the post-contract
old-code INSERT (omitting `discount_percent`) succeeded via the DEFAULT and
was cleaned up. This is a single-run indication on a 2-row table, not a
load test — stated honestly.

Re-run after the index change (D042), 2026-12-02 ≈ 15:10 UTC:
`{"reads":53,"writes":53,"errors":0,"old_code_insert_default_ok":true}`.
Counts vary slightly with loop timing; both runs had zero errors.

## Seed data

`db/seed.sql` (base: two merchants, plans, subscribers, boundary-tenure
subscriptions — sub-1 40 days eligible, sub-2 10 days ineligible — and the
Part 1 orders) + `db/seed-offers.sql` (catalog: pause 30d / downgrade to
basic / discount 20% 1 cycle). Both idempotent; `npm run db:seed` applies
both. Re-seed a fresh volume: `docker compose down -v && docker compose up
--build`.
