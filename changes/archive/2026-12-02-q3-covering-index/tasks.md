# Tasks — q3-covering-index

One task at a time; a task is done when its gates are green and its box is
ticked with a dated note. Approved by the user (D042, reopening D041).

## Testing strategy

Three new tests on the runner's directive path plus a real-file guard; the
existing suite must stay green unchanged. The schema outcome is verified
against the live database (`\d orders`, EXPLAIN at scale), not asserted.

---

### 1. Runner directive + migrations + tests — risk: elevated (schema + runner), size: S
- [x] `scripts/migrate.ts`: a first-line `-- migrate: no-transaction`
  directive skips BEGIN/COMMIT/ROLLBACK; the version is still recorded;
  failure still rethrows without recording. Existing files unchanged.
- [x] `db/migrations/005_orders_covering_index.sql` (CREATE INDEX
  CONCURRENTLY, one statement) and `006_drop_superseded_index.sql`
  (DROP INDEX CONCURRENTLY, one statement).
- [x] Tests: directive path issues no BEGIN/COMMIT; directive failure
  records no version and issues no ROLLBACK; the shipped 005/006 files
  carry the directive, hold exactly one statement, and name the expected
  indexes.
- Acceptance: new tests pass · existing migrate tests unchanged and green ·
  gates green
- Verify: `npm run gates`
- Depends: — · Files: `scripts/migrate.ts`, `db/migrations/005*`, `006*`, `tests/migrate.test.ts`
Done 2026-12-02: directive skips BEGIN/COMMIT/ROLLBACK, version still recorded, failure rethrows without recording. 5 new tests (2 runner paths, 2 real-file guards, 1 index definition); the 4 existing migrate tests unchanged. Gates: 167 api + 20 web.

### 2. Apply and verify the planner — risk: elevated, size: S
- [x] Apply to the dev database; confirm the new index exists and the old
  one is gone.
- [x] Re-run the scale experiment (200k rows inside a rolled-back
  transaction): the shipped query must use the covering index with no Sort
  and no Filter, for both a dense and a selective predicate.
- [x] Re-run gates, the E2E and the live-migration demo; reset the demo row.
- Acceptance: index state verified · EXPLAIN recorded · gates + E2E + demo
  green · demo data reset
- Verify: psql `\d orders`, EXPLAIN ANALYZE, `npm run gates`, `npm run test:e2e`, `npm run demo:live-migration`
- Depends: 1 · Files: (verification only; evidence lands in docs in task 3)
Done 2026-12-02: 005/006 applied; \d orders shows orders_pkey + orders_merchant_status_id_idx, the old index gone; 6 versions tracked. EXPLAIN at 200k rows (rolled back): dense 0.051 ms, selective 0.021 ms, both Index Cond with no Sort and no Filter. E2E green; live demo 53 reads / 53 writes / 0 errors, old_code_insert_default_ok true; demo row reset.

### 3. Docs + converge — risk: normal, size: S
- [x] `docs/technical-questions.md`: Q3 becomes shipped, with the measured
  plans and the invalid-index recovery note.
- [x] `docs/migrations.md`: the 005/006 steps, why CONCURRENTLY needs the
  directive, the one-statement rule, the recovery note.
- [x] `README.md`: layout line and the proven-evidence table.
- [x] `docs/backup-restore.md`: re-verify the scratch dump/restore with the
  new version count and update the recorded numbers.
- [x] Merge the delta into `specs/schema-migrations/`, archive the change.
- Acceptance: every claim traced · links resolve · gates green · delta
  merged · change archived
- Depends: 2 · Files: the four docs, `specs/schema-migrations/spec.md`
Done 2026-12-02: Q3 now shipped with before/after plans and the invalid-index recovery; migrations.md gains steps 5-6, the directive rationale and the demo re-run (53/53); README layout, proven table and Status updated (D041 references corrected); backup-restore re-verified on a scratch database — dump 12,328 B, 6 versions, 2 subscriptions / 3 orders, index state survived, scratch dropped and dump removed.

---

## Discovered Tasks

(none yet)

## Converge (2026-12-02)

All three tasks [x]. Gates green (167 api + 20 web tests, lint, typecheck,
both builds), E2E green, live-migration demo re-run with zero errors, demo
row reset. Delta merged into specs/schema-migrations/ (runner MODIFIED with
the directive scenarios, covering-index requirement ADDED). README Status
and the D041 references updated. Archived to
changes/archive/2026-12-02-q3-covering-index/.
