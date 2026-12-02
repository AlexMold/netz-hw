# 0004. Expand/contract migration, nullable variant

Date: 2026-12-02

## Context

The cancellation feature adds tables and two columns to `subscriptions`,
a table the running app reads and writes. The change must ship without
downtime or data loss, and the app must be rollback-safe: after the
migration, deploying the PREVIOUS code version must not break the
database. A one-step `ADD COLUMN NOT NULL` (without a default) is the
classic unsafe pattern.

## Decision

Ordered expand/contract with the nullable variant (D021), applied by a
tracked runner (`schema_migrations`, one transaction per file, re-run is a
no-op):

1. `001_init.sql` — pre-feature schema (documented assumption).
2. `002_expand.sql` — new tables (`cancellation_offers`,
   `cancellation_attempts`) and NULLABLE `paused_until`,
   `discount_percent`. Additive only; old code never references them.
3. `003_backfill.sql` — `discount_percent = 0` where NULL.
4. Code switch — the deployed app reads/writes the new columns.
5. `004_contract.sql` — `SET DEFAULT 0` + `SET NOT NULL` on
   `discount_percent`. `paused_until` stays nullable (NULL = not paused).

The DEFAULT is the rollback property: old code inserting without
`discount_percent` keeps working after contract. A status-CHECK
constraint migration was rejected as heavier; the nullable variant still
performs a real contract step.

## Consequences

- Easier: no downtime, no data loss, and a rollback that needs no reverse
  migration. Proven, not asserted: the live demo ran concurrent
  old-code-shaped traffic through expand → backfill → contract with 52
  reads / 52 writes / 0 errors, and a post-contract INSERT omitting the
  column succeeded via the DEFAULT (`docs/migrations.md`).
- Harder: five ordered steps instead of one file; the contract step is
  weaker than a CHECK constraint (it enforces presence, not a value
  domain). The dev compose stack applies all four files on start, so the
  ordered sequence under traffic is exercised by the demo script, not by
  compose startup.
- Watch: the "table is in use" premise is constructed (seed + simulated
  traffic), not production load. Premise and performed work are recorded
  separately. A future value-domain constraint would need its own
  expand/contract cycle.
