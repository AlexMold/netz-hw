# schema-migrations — living spec

Verified behavior. Merged from the part-2-cancellation-flow change
(archive: `changes/archive/2026-12-02-part-2-cancellation-flow/`) and the
q3-covering-index follow-up (archive:
`changes/archive/2026-12-02-q3-covering-index/`, D042).

## Requirement: ordered migration runner
The system SHALL provide `npm run db:migrate` applying `db/migrations/*.sql`
in filename order, tracking applied versions in a `schema_migrations`
table, each migration in its own transaction; re-running SHALL be a no-op.
A file whose first line is `-- migrate: no-transaction` SHALL instead run
without BEGIN/COMMIT/ROLLBACK, because `CREATE/DROP INDEX CONCURRENTLY`
cannot execute inside a transaction block; such a file SHALL hold exactly
one statement. Its version SHALL still be recorded, and a failure SHALL
rethrow without recording it. The pre-feature schema (001) SHALL be
documented as an assumption; the dev seed SHALL be separate from
migrations.

### Scenario: fresh database
- **WHEN** db:migrate runs on an empty database
- **THEN** all migrations apply in order and the full schema exists

### Scenario: re-run
- **WHEN** db:migrate runs again with no new files
- **THEN** nothing is applied and the command exits successfully

### Scenario: concurrent index file
- **WHEN** a pending file starts with `-- migrate: no-transaction`
- **THEN** its single statement runs with no BEGIN/COMMIT and its version is recorded

### Scenario: concurrent index file fails
- **WHEN** that statement raises
- **THEN** the error propagates, no version is recorded, and no ROLLBACK is issued

## Requirement: live expand/contract
The feature schema change SHALL ship as ordered steps: expand (new tables
+ nullable columns, no downtime) → backfill → code switch → contract
(discount_percent SET DEFAULT 0 + SET NOT NULL). paused_until SHALL stay
nullable (NULL = not paused). During and after contract, code that inserts
without the new column SHALL keep working via the DEFAULT (rollback-safe).
The "table is in use" premise SHALL be constructed (seed + simulated
concurrent traffic) and the demo evidence recorded, separated from the
premise itself.

### Scenario: migration under traffic
- **WHEN** the live-migration demo applies expand/backfill/contract while concurrent reads/writes run against seeded subscriptions
- **THEN** zero request errors and no downtime are recorded

### Scenario: old-code compatibility after contract
- **WHEN** an INSERT omits discount_percent after the contract step
- **THEN** the row is created with discount_percent = 0 via the DEFAULT

## Requirement: covering index for the tenant-scoped orders listing
The orders table SHALL carry an index on `(merchant_id, status, id)` so the
shipped listing query — equality on merchant and status, `ORDER BY id`,
`LIMIT 100` — is served by one index without a sort. The superseded
`(merchant_id, status)` index SHALL be dropped, its prefix being covered.
Both changes SHALL run CONCURRENTLY so a live table is not write-locked.

### Scenario: planner uses the covering index
- **WHEN** EXPLAIN ANALYZE runs the shipped listing query at scale, for a dense and for a selective predicate
- **THEN** the plan is an index scan on `(merchant_id, status, id)` with no Sort node and no Filter removing rows

### Scenario: index state after migrating
- **WHEN** the migrations have been applied
- **THEN** `orders_merchant_status_id_idx` exists and `orders_merchant_status_idx` does not
