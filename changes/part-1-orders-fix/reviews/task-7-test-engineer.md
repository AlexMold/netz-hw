# Task 7 — Fixed GET /v1/orders route (test-engineer review)

reviewed: 09d8c72 | reviewedBy: test-engineer | decisionLog: D001, D003, D004, D005, D007, D011, D012 | window: be48141..09d8c72 | recheckCondition: re-run T1-T7 and C1-C14 after any change to `src/routes/orders.ts`, `src/validation.ts`, `src/app.ts`, `tests/orders-route.test.ts`, `tests/app.test.ts`, or the task-7 block of `changes/part-1-orders-fix/tasks.md`.

## Verdict

**BLOCK** — two required rows fail (T6, C7). The suite is green, the five requested mutation probes all kill the suite, and every spec scenario in the route delta has a test that fails when the behavior changes. The two blockers are narrow: the spec clause `total_cents: integer` has no test and a mutation removing `.int()` survives 46/46, and the app error-handler 500 branch that `tasks.md` promised to this task did not land and is not recorded either way. Both are regression-detection and record failures, not live defects.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| T1 | Gate suite in order typecheck → lint → test → build | all four exit 0 at 09d8c72; 5 files / 46 tests pass | required | evaluated | PASS |
| T2 | Build-then-test order (cycle-2 failure mode) | `build` then `test` exits 0; `dist/tests` is not collected | required | evaluated | PASS |
| T3 | Claimed test composition | 17 auth + 3 bootstrap + 3 app + 9 repo + 14 route = 46 | required | evaluated | PASS |
| T4 | Every spec scenario pinned by a failing test (probes a-e) | each of the 5 requested mutations fails at least one test | required | evaluated | PASS |
| T5 | Assertions read the spec criterion, not internals | status codes, exact generic bodies, the `scope`/`status` arguments handed to the repository, injected mock results | required | evaluated | PASS |
| T6 | Spec edge cases incl. boundary values | empty id, unknown status, wrong type, empty result, DB rejection, 401, 400 missing/empty/repeated/unknown, injection: covered; integer boundary (`total_cents`) not covered | required | evaluated | FAIL |
| T7 | No existing test weakened to pass | the commit adds `tests/orders-route.test.ts` and modifies no other test or test config | required | evaluated | PASS |
| C1 | Determinism (T6 of the persona list) | full suite green under two shuffle seeds; no clock, network, or sleep dependence; repository mocked, token expiry relative | optional | evaluated | PASS |
| C2 | Probe (a) drop the row `safeParse` | 3 malformed-row tests fail | required | evaluated | PASS |
| C3 | Probe (b) `res.json({ error: String(err) })` in the catch | the DB-rejection test fails on the leaked `relation` text | required | evaluated | PASS |
| C4 | Probe (c) remove `requireAuth` from the route | 5 tests fail (401 plus all scope assertions) | required | evaluated | PASS |
| C5 | Probe (d) scope from `req.query.merchantId` instead of `getAuth` | 2 tests fail (client-merchantId and subscriberId passthrough) | required | evaluated | PASS |
| C6 | Probe (e) status `as string` (the original bug) | 5 tests fail (injection, missing, empty, repeated, unknown) | required | evaluated | PASS |
| C7 | App error-handler 500 branch: test landed, or deferral recorded | no test, no reachable trigger in the shipped tree, and no entry closing the `Fix T1 (cycle 2)` deferral in `tasks.md` | required | evaluated | FAIL |
| C8 | Testing Strategy edge case "object" status | unreachable through this app (simple query parser keeps bracket keys literal); the repeated-key array case is the tested non-string class | optional | notApplicable | — |
| C9 | Allowlist and row-schema mutations beyond the requested probes | widening the allowlist fails 2 tests; optional status fails 1; dropping `id.min(1)` fails 1; leaking `issues` into the 500 body fails 2; dropping `.int()` fails none | optional | evaluated | FAIL |
| C10 | Structural clauses pinned: route try/catch and server-side logging | deleting the `catch` leaves the suite green; deleting both `console.error` calls (row-validation log included) leaves the suite green | optional | evaluated | FAIL |
| C11 | `res.headersSent` guard added by this commit | no test; no HTTP-reachable trigger; the handler is not exported | optional | evaluated | FAIL |
| C12 | Variant-level strictness of the 400 tests | empty/repeated/unknown assert the status only; generic body and "no query runs" are asserted once each on the one shared response line | optional | evaluated | PASS |
| C13 | Commit scope and privacy | 5 files, tests additive only, no absolute paths, no local names in the new files | required | evaluated | PASS |
| C14 | Evidence line numbers reproducible | route 14 / total 46 and the test-to-scenario mapping match the tree | required | evaluated | PASS |

## Findings

### F1 — required — the spec clause `total_cents: integer` has no test (T6, C9)

The response-row requirement in `changes/part-1-orders-fix/specs/orders-api/spec.md` names three row checks: `id` non-empty string, `total_cents` integer, `status` allowlist member. Two of the three are pinned. The third is not.

Probe: delete `.int()` from `src/validation.ts`, leaving `total_cents: z.number()`. Result: **46 of 46 tests pass**. The three malformed-row tests use a string (`"1200"`), which both forms reject. A float row is never sent.

The shipped code is correct: an HTTP probe with `total_cents: 12.5` returns 500 `{"error":"internal error"}`. Current risk is low, because `db/init.sql` declares `total_cents INTEGER` and the driver returns an int4 as a number. The gap is regression detection: a future `numeric` or `float8` column drifts into "number, not integer" and the suite stays green.

Fix: one test, one line, mirroring the existing malformed-row tests with `total_cents: 12.5`.

### F2 — required — the promised error-handler 500 test did not land and the deferral is not recorded (C7)

`tasks.md`, `Fix T1 (cycle 2)`: "500-branch test deferred to task 7 (route failure tests) — recorded, not silent". The earlier task-5 review (R21) accepted the item as `notApplicable` on that promise. Task 7 is the destination, and neither half arrived:

- No test reaches the handler's 500 branch. `tests/app.test.ts` covers 400, 413, 415 only.
- No `tasks.md` text closes or re-defers it. The task-7 Evidence line does not mention it.
- It is not reachable through the public API in the shipped tree: a valid-JSON `POST /v1/orders` returns 404, body-parser emits only the three mapped `type` values, and the route catches every error it can produce. The handler is also not exported, so a supertest test cannot mount it around a synthetic throwing route.

A rejection probe shows the branch works when it is reachable: deleting the route's `catch` sends the pool rejection to the handler, which answers the same generic 500 and the DB-rejection test still passes.

The honest resolution is one `tasks.md` line: "error-handler 500 branch is not reachable in the shipped tree; covered indirectly by the route catch; no test added, rationale recorded". Until that line exists the deferral is dangling, which is the failure mode the earlier review explicitly wanted avoided.

### F3 — optional — the structural clauses "wrap in try/catch" and "details logged server-side only" are not pinned (C10)

Probe: replace the route's `catch` body with `throw err`. Result: 46/46 green, because the app handler produces the same generic 500 and the DB-rejection test asserts exactly that. Probe: delete both `console.error` calls, including the row-validation log that the code comment presents as the fail-closed diagnostic. Result: 46/46 green.

Behavior stays spec-compliant in both mutants, so this is not a correctness gap. It is a drift gap: two sentences of the delta spec are unenforced. A `console.error` spy on both failure paths would pin the logging half; the try/catch half is structure and probably belongs in the record, not in a test.

### F4 — optional — the `res.headersSent` guard added by this commit has no test and no reachable trigger (C11)

The guard is new code in this diff (review carry O3). Nothing exercises it: no route writes headers and then throws, and `errorHandler` is not exported. Testable only after exporting the handler and mounting a synthetic throwing route. Record it as untested-by-design, or export and test it; do not claim coverage.

### F5 — optional, no action — object-shaped status cannot reach the validator

Express 5's default query parser keeps bracket syntax literal: `?status[$ne]=paid`, `?status[0]=paid` and `?status[]=paid` all leave `req.query.status` undefined and land on the missing-status branch (400, zero repository calls). `?status=paid&status=refunded` yields an array and is covered by the repeated-status test. The Testing Strategy line "empty/array/object/unknown status" is therefore satisfied in practice by the array case. A true object needs the extended parser; if that ever lands, the zod enum already rejects it.

### F6 — optional, no action — variant-level body assertions are thinner than the scenario text

The invalid-status scenario says every variant answers 400 "with a generic validation error and no query runs". Only the injection and missing tests assert the body, and only those two assert that no query ran. This is acceptable here, unlike the task-5 auth case: all five variants leave through one `res.status(400).json({ error: "invalid status parameter" })` line, and the injection test asserts that body by exact equality, so a leaky 400 body fails immediately.

## Evidence

All gates and mutations ran on a scratch copy outside the repo tree with `node_modules` linked. The copy was deleted after the review. The repo working tree and the shared stack were untouched.

- T1: `npm run typecheck` exit 0. `npm run lint` exit 0 ("Checked 15 files. No fixes applied."). `npm test` 5 files / 46 tests. `npm run build` exit 0.
- T2: `npm run build` then `npm test` → 46 passed. `dist/tests` exists and is not collected.
- T3: per-file counts from the JSON reporter: `auth.test.ts` 17, `bootstrap.test.ts` 3, `app.test.ts` 3, `orders-repo.test.ts` 9, `orders-route.test.ts` 14.
- T4 / C2: dropping the row `safeParse` fails "malformed row (wrong type)", "unknown status", "empty id".
- T4 / C3: `res.status(500).json({ error: String(err) })` fails "maps a repository rejection to a generic 500 without internals".
- T4 / C4: removing `requireAuth` fails 5 tests, including "rejects an unauthenticated request with 401 before any query".
- T4 / C5: `{ merchantId: String(req.query.merchantId ?? getAuth(req).merchantId) }` fails "ignores a client-supplied merchantId" and "passes subscriberId from the token into the scope".
- T4 / C6: `status: req.query.status as string` fails 5 tests (injection, missing, empty, repeated, unknown).
- T6: probe `total_cents: 12.5` against the shipped route → 500 generic. Dropping `.int()` → 46/46 green (F1).
- T7: `git diff --name-status be48141..09d8c72 -- tests vitest.config.mts` → `A tests/orders-route.test.ts` only.
- C1: `--sequence.shuffle=true` with seeds 7 and 99 → 46 passed each. Tokens use `setExpirationTime("1h")`; the repository module is mocked; no sleep, no socket.
- C8: bracket-syntax probes against `createApp()` with a valid token → 400 for `status[$ne]`, `status[0]`, `status[]`, and an unrelated `stats` key, each with zero repository calls.
- C9: adding `"shipped"` to `ORDER_STATUSES` fails "rejects an unknown status" and "fails closed on a row with an unknown status". `status` made `.optional()` fails "rejects a missing status". `id: z.string()` fails "fails closed on a row with an empty id". Adding `issues` to the 500 body fails "leaking no data" and "unknown status".
- C10: `throw err` in the catch → 46/46 green. Both `console.error` calls removed → 46/46 green (F3).
- C13: `git diff --stat be48141..09d8c72` lists `tasks.md`, `src/app.ts`, `src/routes/orders.ts`, `src/validation.ts`, `tests/orders-route.test.ts`; a scan of the new files for absolute paths, home directories and local names returns nothing.
- C7: `POST /v1/orders` with valid JSON and `Content-Type: application/json` → 404; `grep` for `500-branch` finds only the `Fix T1 (cycle 2)` line and the earlier task-5 review (F2).

## Decision log rows checked

- D001 and D003 (scope only from verified claims; no scope-less read path): C5 proves the route takes the scope from `getAuth` and ignores the query; C4 proves the middleware is what supplies it. The repository's own scoping is task 6 territory and is not re-probed here.
- D004 (validate both boundaries, fail closed): request boundary proven by C6 with five variants; response boundary proven by C2 with three malformed rows. The `integer` half of the response boundary is the gap (F1).
- D005 (zod for boundaries, Vitest + supertest): both boundaries are zod; the route tests are supertest against `createApp()`; the pool is never contacted.
- D007 (allowlist `pending|paid|refunded|cancelled`; invalid input 400; DB error or malformed row 500 generic): C6 and C9 prove the allowlist rejects outside values and rejects widening; C2, C3 and C9 prove the 500 paths stay generic.
- D011 (reads bypass the service layer, with a comment): the comment is present in `src/routes/orders.ts`. No test obligation follows from it.
- D012 (folder structure): `src/validation.ts` is a boundary module, not a layer violation; the route imports only `express`, the middleware, the repository and the validation module.

## Limits

- No coverage provider is installed, so line and branch coverage were not measured; the case for coverage rests on the mutation probes.
- Mutations are single-point edits on a copy. A coordinated rewrite of validation plus route is not modelled.
- The author's live smoke against the containerized stack and the warm-token p95 numbers were not re-run: the shared stack had to stay untouched, and those numbers are the author's measurement, not a verified artifact of this review. `PERF.md` does not exist yet in the tree (it is task-8 carry).
- The PostgreSQL side of the route (real driver row types) was not exercised; it belongs to the manual checkpoint.
- Review did not spawn workers or subagents, and edited no repo file other than this report.