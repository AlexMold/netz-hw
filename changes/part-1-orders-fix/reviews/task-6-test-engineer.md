# Task 6 — Scope-enforcing orders repository (test-engineer review)

reviewed: a3ef176 | reviewedBy: test-engineer | decisionLog: D003, D004, D005, D007, D011, D012 | window: 97386e7..a3ef176 | recheckCondition: re-run C1-C15 after any change to `src/repositories/orders.ts`, `tests/orders-repo.test.ts`, the `tests` entry of `tsconfig.json` include, `vitest.config.mts`, or the mock factory; re-run C19-C20 after any change to the guard expression or to the SQL/parameter list.

## Verdict

**DEGRADE** — every required check passes. All four required mutation probes fail the suite. Two optional checks fail: the `typeof` guard for a non-string `merchantId` is not covered (C19), and the assertions inspect one call only, so a second unscoped or string-interpolated query survives (C20).

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| C1 | Gate suite, out-of-tree copy | `typecheck`, `lint`, `test`, `build` exit 0; 30 tests pass | required | evaluated | PASS |
| C2 | Test composition | 17 auth + 3 bootstrap + 3 app + 7 repo = 30 | required | evaluated | PASS |
| C3 | Build-then-test order | `build` then `test` exits 0; `dist/tests` is not collected | required | evaluated | PASS |
| C4 | Claimed behavior coverage | each of the 7 claimed behaviors has a test that fails when the behavior changes | required | evaluated | PASS |
| C5 | Probe (b) interpolate `status` | interpolation fails 3 tests | required | evaluated | PASS |
| C6 | Probe (c) drop `merchant_id` predicate | 3 tests fail | required | evaluated | PASS |
| C7 | Probe (d) remove trim | 2 tests fail | required | evaluated | PASS |
| C8 | Probe (a) remove runtime guard | 4 guard tests fail | required | evaluated | PASS |
| C9 | Guard ordering before query | guard moved after the query fails 4 tests on "to not be called at all" | required | evaluated | PASS |
| C10 | Type-level proof is load-bearing | `merchantId?:` → `npm run typecheck` fails TS2578; `scope: any` → 2× TS2578 | required | evaluated | PASS |
| C11 | Directive target | directives suppress TS2741 (missing `merchantId`) and TS2345 (`null`) | required | evaluated | PASS |
| C12 | Assertion target | assertions read public behavior (SQL text, bound values, rows), not private internals | required | evaluated | PASS |
| C13 | Parameter order | swapping the bound values fails 3 tests | required | evaluated | PASS |
| C14 | Rows passthrough | returning the driver result wrapper instead of `result.rows` fails 1 test | required | evaluated | PASS |
| C15 | Spec edge cases | empty, whitespace, missing key, `null` scope, injected status, empty `rows` | required | evaluated | PASS |
| C16 | T5, no weakened tests | the commit adds 2 files and modifies none | required | evaluated | PASS |
| C17 | Determinism (T6) | shuffled suite green twice; no clock, no network; `mockReset` per test | optional | evaluated | PASS |
| C18 | Repo-level pool rejection | the repository has no catch by design; the route owns the failure path | required | notApplicable | — |
| C19 | Non-string `merchantId` branch | a non-string value is tested and the `typeof` guard is pinned | optional | evaluated | FAIL |
| C20 | Call-count assertion strength | an extra unscoped or string-interpolated query fails the suite | optional | evaluated | FAIL |
| C21 | Commit scope and privacy | only 2 new files, no absolute paths, no usernames | required | evaluated | PASS |

## Findings

### F1 — optional — the `typeof` guard for a non-string `merchantId` has no test (C19)

`orders.ts` guards with `typeof scope?.merchantId === "string"`. No test passes a non-string value. Mutation: replace the ternary with `scope?.merchantId?.trim() ?? ""`. Result: 7 tests pass.

Impact is low. Both forms reject before the query. Only the error text differs: `Error("listOrders requires a non-empty merchantId scope")` against `TypeError("...trim is not a function")`. The code comment claims support for JS callers and casts. One test with `merchantId: 123` closes the claim.

### F2 — optional — the assertions inspect one call, so a second query survives (C20)

`toHaveBeenCalledWith` passes on any matching call. `not.toContain` reads `queryMock.mock.calls.at(0)`. Two mutations pass all 7 tests:

- `await pool.query("SELECT id, total_cents, status FROM orders");` before the scoped query — an unscoped read inside `listOrders`.
- `await pool.query("SELECT id FROM orders WHERE status = '" + status + "'");` after the scoped query — the Part 1 injection defect inside `listOrders`.

Both mutants break the spec criterion "always binds `merchant_id`" and "the value never reaches SQL text". The shipped code is correct, so this is a regression-detection gap, not a current defect. One line closes it: `expect(queryMock).toHaveBeenCalledTimes(1)` in the bind test, and check every call's SQL text in the injection test.

## Evidence

All gates and mutations ran on a scratch copy outside the repo tree with `node_modules` linked. The copy is deleted after this review. The repo working tree is unchanged.

- C1: `npm run typecheck` exit 0. `npm run lint` exit 0 (1 info: string concatenation in the `src/routes/orders.ts` snapshot). `npm test` 4 files / 30 tests. `npm run build` exit 0.
- C2: verbose reporter lists the 7 repository tests, 3 bootstrap, 3 app, 17 auth.
- C3: `dist/tests/orders-repo.test.js` exists after the build and is not collected; `npm test` stays at 30 tests.
- C4: the 7 tests map one-to-one to the claim lines; `npm test -- orders-repo` runs 7.
- C5: mutation fails the bind, injection and trim tests with `expected "vi.fn()" to be called with arguments`.
- C6: mutation fails the same 3 tests.
- C7: mutation fails the trim and whitespace tests.
- C8: mutation fails the 4 guard tests.
- C9: mutation fails the 4 guard tests with `expected "vi.fn()" to not be called at all, but actually been called 1 times`.
- C10: `merchantId?: string` gives `tests/orders-repo.test.ts(58,5): error TS2578`; `scope: any` gives TS2578 on lines 58 and 65. `npm run typecheck` is the gate that collects these, because `tsconfig.json` includes `tests`.
- C11: with both directives removed, typecheck reports `TS2741: Property 'merchantId' is missing in type '{}'` and `TS2345: Argument of type 'null' is not assignable to parameter of type 'MerchantScope'`.
- C13: `[status, merchantId]` fails 3 tests. Renumbering `$1`/`$2` in the SQL fails the same 3.
- C14: `return result;` fails the bind test.
- C17: seeds `1796209910176`, `1796209941142`, `1796209941542`; 30 passed each run.
- C20: both mutants verified with `diff` against the pristine file and a full repository test run.

## Decision log rows checked

- D003 (repository requires `merchantId` by type and runtime guard, no scope-less path): C10 and C11 prove the type gate; C8 and C9 prove the runtime gate before any query. The gap is in the test strength, not in the code (C19, C20).
- D004 (validate both boundaries): correct at this layer. Rows leave the repository unvalidated as `unknown[]` by design; C14 pins the passthrough. Row-shape validation is task 7 work.
- D005 (pg driver, Vitest): the pool is mocked; no driver call and no network.
- D007 (status allowlist, invalid input → 400): not enforced here by design. The repository accepts any `status` string; task 7 owns the allowlist.
- D011 (CQRS-lite, read → repository directly, code comment required): the comment lands in `src/routes/orders.ts` in task 7, not in this commit. No conflict.
- D012 (folder structure): `src/repositories/orders.ts` matches; the file imports only `../db`.

## Limits

- Coverage percentage was not measured: no coverage provider is installed, and installing one would change `package-lock.json`.
- C5 and C20 mutation evidence covers the injected `status` value only. The tests bind `merchantId` as a value by exact argument match, so the same interpolation defect in `merchantId` would also be caught on the first call.
- The exact SQL literal is duplicated in the test. Any formatting or column change in the repository fails 3 tests without a behavior change. This is the cost of the required "test asserts SQL text" acceptance line; keep it.
- `src/routes/orders.ts` still queries the pool directly with string concatenation. This is the accepted snapshot state until task 7, and no test covers it here.
- Mutations are single-point edits on a copy. A rewrite of the guard and the query together is not modelled.
- The review did not spawn workers, did not run the implementation against a real database, and left the repo and the shared stack untouched.