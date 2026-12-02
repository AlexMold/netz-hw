reviewed: 317e944..464945d | reviewedBy: test-engineer (recheck cycle 1) | decisionLog: D003, D004, D008, D013, D018, D019, D020, D021, D022, D024, D025, D027, D028, D030, D032, D033, D035, D036 | window: 2026-12-02T13:57–14:08Z | recheckCondition: diff changed / gates re-run / spec amended

# Ship recheck cycle 1 — test engineering

Scope: the whole change, re-evaluated after remediation commits d69b382,
3414315, 464945d. The API image was rebuilt from the reviewed tree before
the live probes. The compose stack was reused.

## Checks

| # | Subject | Criterion | Req | State | Verdict |
|---|---|---|---|---|---|
| T1 | Full gate run | `npm run gates` green: typecheck (api+web), lint 48 files, 160 root tests in 14 files, 20 web tests in 3 files, api build, web build. `npm run test:e2e` green once: 1 test, 437 ms, fixture reset `DELETE 4` / `UPDATE 1`. | required | evaluated | PASS |
| T2 | New behavior covered by a test | Every new branch has a test: serialized start (3 tests, lock→check→insert order), post-lock re-read replay, post-lock different key 409, `iat` skew, cross-scope 23505 → 409, key/path mismatch → 409, and the six former gaps. | required | evaluated | PASS |
| T3 | Assertions check the spec criterion | The same-key tests assert replay 200 plus no second effect, and the mocked 23505 test is scoped to the cross-attempt unique race. The six former gaps assert delta criteria: 200/404/500 bodies, 403 per endpoint, migration order and no-op, effect column and scope binding, `SELECT 1`. | required | evaluated | PASS |
| T4 | Spec edge cases tested | Empty set, eligibility boundaries, failure rollbacks, /readyz 503, malformed row 500 are tested. Concurrency is tested by mocked interleaving plus lock-order assertions, and verified live (see F1, F2). | required | evaluated | PASS |
| T5 | No existing test weakened "to pass" | The remediation diff removes no assertion. Four start tests moved from `getSubscription` to `lockSubscription` because the delta requires the serialized path (recorded in tasks.md). Token helpers gained `iss`/`aud` (D018); the listing SQL gained `ORDER BY id LIMIT 100` (D027). | required | evaluated | PASS |
| T6 | Fixtures free of order, network, clock | Unit fixtures mock pool and pass `now` as a parameter. The E2E depends on one shared dev row and on the live stack. D032 accepts this. A concurrent review process drove the same stack during this review. | optional | evaluated | DEGRADE |

## Findings

### F4 (open, optional, DEGRADE) — E2E fixture shares one dev row

- Criterion: T6, fixtures do not depend on shared mutable state.
- Record: D032 chose the shared-row reset over an E2E-only seed. The spec
  header states the limit. tasks.md carries the disposition. The record is
  honest: it names the interference and does not claim isolation.
- Evidence: a concurrent process in the same working tree ran probes against
  the same compose stack at 14:02Z. Row counts changed between this
  reviewer's probes. The E2E reset is `DELETE FROM cancellation_attempts`
  plus one row update, so two runs overwrite each other.
- Impact: two reviewers cannot run `npm run test:e2e` at the same time.
- Status: accepted by D032, not fixed. No required check depends on it.

## Closed findings

### Prior F1 — concurrent starts created more than one open attempt

- Closed by d69b382. `startCancellation` now runs one transaction with
  `lockSubscription` first.
- Probe A: 5 parallel starts → 5×200, one attempt id in all 5 responses,
  1 open row in the database.
- Probe B: 8 parallel starts → 8×200, 1 open row.
- Tests: lock→check→insert order on one client, ROLLBACK plus release on
  insert failure, later start returns the committed attempt.

### Prior F2 — concurrent same-key accept answered 409

- Closed by 3414315. The attempt is re-read after the subscription lock.
  The fresh row decides replay versus conflict.
- Probe A: 6 parallel same-key accepts → 6×200 in three rounds. One apply
  and five replays per round. `discount_percent` was 20 once, and 1 keyed
  attempt remained.
- Probe B (mixed load): 3 starts plus 3 same-key accepts in parallel →
  6×200, 1 attempt, 1 effect.
- Tests: post-lock re-read replays 200 with no claim and no effect; a
  different key on an applied attempt answers 409; the mocked 23505 test
  stays for the cross-attempt unique race and is now labelled as such.

### Prior F3 — six spec scenarios had no test

- Closed. Each scenario now has a test that asserts the delta criterion:
  1. Subscription read: owned 200 with the claim scope, foreign 404 generic,
     malformed row 500 with no row value in the body or the log
     (`tests/app.test.ts`).
  2. Merchant-only token: 403 on offers, accept, confirm and the read, with
     no service call (`tests/cancellation-route.test.ts`).
  3. Migration runner: sorted application on one transaction per file,
     tracking table before the version read, re-run no-op, ROLLBACK on
     failure (`tests/migrate.test.ts`, 4 tests).
  4. Effects: `applyPause`/`applyDowngrade`/`applyDiscount` SQL column plus
     full scope binding, and scope-less rejection before any query
     (`tests/repos.test.ts`).
  5. `/readyz` probe: `SELECT 1` only (`tests/repos.test.ts`).
  6. Malformed-row 500 branch reached through a row that fails the schema,
     not through a rejected promise (item 1).

## Verified live, no finding

- Reset after the probes: `sub-1` is `active` with `discount_percent` 0 and
  0 attempt rows.
- Delta text now matches the code: lock first, then re-read, then claim.

## Limits

- Not run by instruction: `npm run demo:record` and
  `npm run demo:live-migration`.
- The concurrency evidence is live probes plus mocked interleaving. The
  repository has no database-backed concurrency test.
