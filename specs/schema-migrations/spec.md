# schema-migrations — living spec

Verified behavior. Merged from the part-2-cancellation-flow change
(archive: `changes/archive/2026-12-02-part-2-cancellation-flow/`).

## Requirement: ordered migration runner
The system SHALL provide `npm run db:migrate` applying `db/migrations/*.sql`
in filename order, tracking applied versions in a `schema_migrations`
table, each migration in its own transaction; re-running SHALL be a no-op.
The pre-feature schema (001) SHALL be documented as an assumption; the
dev seed SHALL be separate from migrations.

### Scenario: fresh database
- **WHEN** db:migrate runs on an empty database
- **THEN** all migrations apply in order and the full schema exists

### Scenario: re-run
- **WHEN** db:migrate runs again with no new files
- **THEN** nothing is applied and the command exits successfully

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
