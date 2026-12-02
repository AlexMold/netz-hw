# Q3 — covering index for the tenant-scoped orders listing

## Goal

Ship the measured index fix: `(merchant_id, status, id)` so the shipped
query (`WHERE merchant_id = $1 AND status = $2 ORDER BY id LIMIT 100`) is
served by one index — no sort, no primary-key walk.

## Context

An independent completeness audit (fresh context, read-only) ranked this
the main deep-dive risk: `docs/technical-questions.md` shows with real
`EXPLAIN ANALYZE` plans that the shipped `(merchant_id, status)` index is
not chosen at scale, while the better index was recorded but not shipped
(D041). The user reopened that decision → **D042**.

## Approach

- **Runner**: a `-- migrate: no-transaction` first-line directive.
  `CREATE/DROP INDEX CONCURRENTLY` cannot run inside a transaction block,
  and node-pg sends multi-statement text as one implicit transaction — so
  a directive file holds exactly **one** statement and skips
  BEGIN/COMMIT/ROLLBACK. All existing files are unchanged in behavior.
- **005** creates `orders_merchant_status_id_idx` CONCURRENTLY.
  **006** drops the superseded `orders_merchant_status_idx` CONCURRENTLY
  (the new index's prefix covers every use of the old one).
- **Tests**: the directive path (no BEGIN/COMMIT), its failure path (no
  version recorded, no ROLLBACK), and a real-file guard (directive present,
  exactly one statement, expected index definitions).
- **Docs**: Q3 becomes "shipped" with the measured plans; `docs/migrations.md`
  gains the steps, the CONCURRENTLY constraint and the invalid-index
  recovery; README layout/proven table; `docs/backup-restore.md` version
  count re-verified on a scratch database.

Rejected alternatives:

- A transactional `CREATE INDEX` — simpler, but it takes a write lock on a
  live table, the opposite of the property this repo claims.
- Splitting statements inside the runner — a SQL parser for no benefit;
  one statement per file is simpler and safer.

## Decisions (logged)

- **D042**: reopen D041, ship the covering index as 005/006 with
  non-transactional runner support.

## Notes

Known limit, documented not hidden: a failed CONCURRENTLY build leaves an
INVALID index, and `IF NOT EXISTS` will not replace it. Recovery is
`DROP INDEX CONCURRENTLY` then re-run.

## Annotations

- A1: done-states are checkable (tests pass, `\d orders` shows the new
  index and not the old, EXPLAIN uses it, gates green).
- A2: order 1 → 2 → 3; docs follow the verified schema, not the intent.
- A3: testing = 3 new runner/migration tests + the existing suite + a real
  EXPLAIN at scale.
- A4: acceptance is behavioral (planner choice, index presence), not prose.
- A5: D042 supersedes D041; no other active row is contradicted.
- A6: traces to the schema-migrations delta (MODIFIED runner, ADDED index).
