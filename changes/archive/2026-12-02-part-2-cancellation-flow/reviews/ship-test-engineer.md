reviewed: 317e944..0ad4e5c | reviewedBy: test-engineer | decisionLog: D003, D004, D008, D013, D018, D019, D020, D021, D022, D024, D025, D026, D027, D030, D031, D032, D033 | window: 2026-12-02T13:39–13:44Z | recheckCondition: diff changed / gates re-run / spec amended

# Ship review — test engineering

Scope: the whole change `changes/part-2-cancellation-flow/` (tasks 1–18).
All commands were run by this reviewer on the current HEAD. The compose
stack was already running.

## Checks

| # | Subject | Criterion | Req | State | Verdict |
|---|---|---|---|---|---|
| T1 | Full gate run | `npm run gates` green: typecheck (api+web), lint 47 files, 138 root tests in 13 files, 20 web tests in 3 files, api build, web build. `npm run test:e2e` green twice (488 ms, then 513 ms with `DELETE 1`, so the fixture reset works). | required | evaluated | PASS |
| T2 | New behavior covered by a test | Every branch of the delta specs has a test from the Testing Strategy. Two spec requirements fail when run concurrently, and several spec scenarios have no test at all (F1, F2, F3). | required | evaluated | FAIL |
| T3 | Assertions check the spec criterion | The same-key race test asserts a mocked `23505` path that the real flow never reaches, so it verifies nothing about the live behavior (F2). The other assertions map to spec criteria. | required | evaluated | FAIL |
| T4 | Spec edge cases tested | Concurrency edges that the specs state are untested: two concurrent starts, two concurrent same-key accepts. Sequential paths are covered. (F1, F2, F3) | required | evaluated | FAIL |
| T5 | No existing test weakened "to pass" | The diff removes no assertion. Helpers gained `iss`/`aud` (D018) and the listing SQL gained `ORDER BY id LIMIT 100` (orders-api delta, D027). Every change follows a delta. | required | evaluated | PASS |
| T6 | Fixtures free of order, network, clock | Unit fixtures reset mocks per case and eligibility takes `now` as a parameter. The E2E mutates one shared dev row and resets it in `beforeAll` (D032). A parallel process reset that row during this review (F4). | optional | evaluated | DEGRADE |

## Findings

### F1 — Concurrent starts create more than one open attempt (BLOCK)

- Criterion: delta `cancellation-flow`, "start cancellation": at most one open
  attempt per subscription.
- Evidence: 4 parallel `POST /v1/subscriptions/sub-1/cancellation` requests
  created 4 open attempts. 8 parallel requests created 5 open attempts. Both
  results reproduced.
- Cause: `startCancellation` reads the open attempt and then inserts. The read
  and the insert are not serialized. The schema has no unique index on open
  attempts.
- Test gap: `tests/cancellation-service.test.ts` tests the repeat start in
  sequence only. No test runs two starts at the same time.
- Impact: one subscription can hold several open attempts. A later accept can
  then apply an offer through any of them.
- Recheck: run the parallel start check again and count the open rows.

### F2 — A concurrent same-key retry answers 409 instead of a 200 replay (BLOCK)

- Criterion: delta `cancellation-flow`, "idempotent accept", same-key retry
  scenario: the stored outcome replays with 200.
- Evidence: 6 parallel accepts with one `Idempotency-Key` gave 1×200 + 5×409
  (two rounds) and 5×200 + 1×409 (one round). Three rounds, one behavior.
- Cause: the losing request waits on the subscription lock. It then reads the
  accepted outcome. The 90-day cooldown filter removes the discount offer, so
  `eligible.find` misses and the service answers 409. The cheap key lookup
  runs before the lock and misses the in-flight request.
- Test gap: `tests/accept-offer.test.ts` "concurrent same-key race" mocks error
  code `23505` and asserts a replay. The live flow does not raise `23505`
  there, because the `WHERE idempotency_key IS NULL` claim returns no row and
  the service answers a conflict. The test passes without proving the
  scenario.
- Impact: a duplicate send shows an error although the effect applied once.
  The idempotency contract is not met under real concurrency.
- Recheck: run the 6-way duplicate check again and count the 200 and 409
  responses.

### F3 — Spec scenarios with no automated test (BLOCK)

No test covers these. Each one was checked by other means, where possible.

1. `GET /v1/subscriptions/:id`, owned 200 and foreign 404 (delta
   `subscriptions`, "subscription read"). Live check: foreign token → 404
   `{"error":"not found"}`; owned token → 200 with id, plan, status, period
   dates, `paused_until`, `discount_percent`. The E2E reads 200 only. The 404
   path has no test.
2. Merchant-only token → 403 on every subscriber-scoped endpoint. Only the
   start endpoint has a test. Live check: 403
   `{"error":"subscriber context required"}` on start, offers, accept, confirm.
   The guard is mounted on both routers, so this is structural, but untested.
3. Migration runner, fresh database and re-run no-op (delta
   `schema-migrations`, "ordered migration runner"). Live check: `npm run
   db:migrate` answered "migrations up to date"; `schema_migrations` held all
   four versions. The fresh-database half has no test in the tree.
4. Pause and downgrade effects (delta `subscriptions`, "subscription lifecycle
   effects"). `applyPause` and `applyDowngrade` are asserted as mocked calls
   only. Their SQL is not tested, so a wrong column name would pass. The E2E
   proves the discount effect only.
5. The malformed-row 500 branch of the read route. `tests/app.test.ts` covers
   the 500 branch through a rejected repository promise, not through a row
   that fails `subscriptionRowSchema`.
6. `GET /readyz` probe SQL (`SELECT 1`). The app tests mock
   `checkDatabaseReady`.

Recheck: add the tests, then run `npm run gates` and `npm run test:e2e`.

### F4 — E2E fixture depends on one shared dev row (DEGRADE, optional)

- Criterion: T6, fixtures do not depend on order or network.
- Evidence: during this review a parallel process ran the same E2E spec and
  reset the fixture. An accept request then answered 404 for an attempt that
  the reset had deleted. Both E2E runs passed in isolation.
- Impact: two reviewers cannot run `npm run test:e2e` at the same time against
  one stack. The reset in `beforeAll` also hides this from the reporting.
- Recheck: run two E2E runs in parallel and observe the interference.

## Verified live, no finding

- Two accepts with different keys raced: 200 + 409, and `discount_percent`
  was 20 once. The row lock serializes them as the delta requires.
- Old-code INSERT without `discount_percent` after contract succeeded with
  default 0 (run inside a rolled-back transaction; no rows left).
- Contract state matches D021: `discount_percent integer NOT NULL DEFAULT 0`,
  `paused_until` nullable.
- Demo stack state was restored after the checks.

## Notes

- Delta `cancellation-flow` lists "claim the slot, lock the subscription row".
  The code locks first and claims second, and `tests/accept-offer.test.ts`
  pins that order. The guarantees hold. The delta text should match the code
  at converge.
- Not run: `npm run demo:live-migration` (it resets the feature schema on the
  dev stack) and `npm run demo:record`.

## Recommended next pass

One remediation cycle for F1–F3, then a re-run of this rubric. A second
reviewer pass is not needed for T1/T5/T6.