# Task 5 test review

reviewed: 73c3aea | reviewedBy: test-engineer | decisionLog: D001, D004, D005, D007, D012 | window: 8a93526..73c3aea | recheckCondition: re-run R1-R4 and R6-R18 after the auth tests gain handler non-invocation, algorithm pin, per-branch generic body and claim-boundary assertions, or after task 7 mounts `requireAuth` on the orders route.

## Verdict

**BLOCK** — three required rows fail (R9, R10, R11). The suite is green and the four spec rejection paths are covered. The spec clause "the handler never runs" and the HS256 algorithm pin have no test, and two of three 401 branches never assert the generic body. Each failure is reproducible by a mutation that keeps the suite fully green.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| R1 | Gate suite, order typecheck → lint → test → build | All four commands exit 0; typecheck clean, lint exit 0, 16 tests pass, build emits | required | evaluated | PASS |
| R2 | Build-then-test order (cycle-2 failure mode) | `npm run build` then `npm test` exits 0; dist/tests not collected | required | evaluated | PASS |
| R3 | Task verify command | `npm test -- auth` reports 11 passed | required | evaluated | PASS |
| R4 | Carry O4: lint glob covers `vitest.config.mts` | `npm run lint` inspects the config; exit 0; one info finding from the known-buggy orders snapshot | required | evaluated | PASS |
| R5 | Carry O2: `--passWithNoTests` dropped | Script is `vitest run`; suite has 16 tests, so an empty run fails loudly | required | evaluated | PASS |
| R6 | Spec scenario "valid token" | Handler receives `req.auth` from verified claims only (`{merchantId}` exact body match) | required | evaluated | PASS |
| R7 | Spec requirement, optional `subscriberId` | Present claim is passed through; absent claim is not invented | required | evaluated | PASS |
| R8 | Spec scenario "rejected token", four named causes | Missing header, bad signature, expired, absent `merchantId` → 401 each | required | evaluated | PASS |
| R9 | Spec scenario "rejected token", THEN clause "the handler never runs" | No test observes handler invocation on any rejection path | required | evaluated | FAIL |
| R10 | Spec requirement "signed HS256 JWT" | Algorithm pin (`algorithms: ["HS256"]`) has no test | required | evaluated | FAIL |
| R11 | Spec scenario "rejected token", "generic error body" | Body asserted on one of three rejection branches | required | evaluated | FAIL |
| R12 | Assertion style | Assertions use HTTP status/body and the `req.auth` payload, not module internals or call counts | required | evaluated | PASS |
| R13 | Edge cases, expired and tampered tokens | Garbage token, wrong-secret signature, expired token all rejected | required | evaluated | PASS |
| R14 | Edge cases, claim shape boundaries | Empty-string `merchantId`, non-string `subscriberId`, non-number `exp` untested | optional | evaluated | FAIL |
| R15 | Edge case, unset env at import | `DATABASE_URL` and `JWT_SECRET` guards tested and non-vacuous | required | evaluated | PASS |
| R16 | T5: no existing test weakened to pass | Commit adds three assertions to `tests/app.test.ts`; no assertion removed or relaxed anywhere | required | evaluated | PASS |
| R17 | Determinism (T6) | Shuffled order ×2 and per-file runs green; relative expiry only; no network, no real pool, no clock dependency | optional | evaluated | PASS |
| R18 | Carry O1: 415 guard | Test fails (500) when the charset mapping is removed from the error handler | required | evaluated | PASS |
| R19 | `src/scripts/mint-token.ts` | Dev-only tool; the Testing Strategy requires no test for it | optional | notApplicable | — |
| R20 | HTTP-level 401 contract against `src/app.ts` | Middleware is not mounted on `/v1` yet (task 7) | optional | notApplicable | — |
| R21 | 500-branch error-handler test | Deferred to task 7 and recorded in `tasks.md` | optional | notApplicable | — |

Every FAIL below was reproduced on a copy of the repo outside the repo tree, with `node_modules` linked. The repo working tree was not modified.

## Findings

### F1 — required — the "handler never runs" clause has no test (R9)

The delta spec states that on rejection the handler never runs. No test in `tests/auth.test.ts` observes handler invocation. The tests assert the 401 status only.

Mutation: every rejection path calls `next()` after `res.status(401).json(...)`. Result: 16 of 16 tests pass. The probe handler executes after the 401 is sent. A route with a side effect (a write, a cache fill, an audit log) would act on a rejected request, and the suite would stay green.

Fix: add one test per rejection branch. Use a handler that records the call and sends no response. Assert `handlerCalls` is 0 together with the 401. One parametrized test over the five rejection causes is enough.

### F2 — required — the HS256 algorithm pin has no test (R10)

The requirement says the token is an HS256 JWT. `src/middleware/auth.ts` pins `algorithms: ["HS256"]`. No test covers the pin.

Mutation: drop the `algorithms` option. Result: 16 of 16 pass. Probe against jose with the same secret: an HS512 token is rejected with `ERR_JOSE_ALG_NOT_ALLOWED` while the pin is present, and accepted (HTTP 200) once the pin is gone. So the pin is load-bearing and untested.

Negative result, recorded so it is not re-litigated: `alg: none` is rejected by jose for a symmetric key with and without the pin (`ERR_JOSE_NOT_SUPPORTED`). That rejection comes from the library, not from this test suite.

Fix: add one test. Sign an HS512 token with the test secret. Expect 401 and the generic body.

### F3 — required — the generic 401 body is asserted on one branch only (R11)

The spec requires "401 with a generic error body" for every rejection cause. `tests/auth.test.ts` compares `res.body` only in the missing-header test. The claim-check branch and the `catch` branch assert the status alone.

Mutation: return `{ error: "missing or invalid merchantId/exp claim" }` from the claim branch and `{ error: "invalid token", detail: String(e) }` from the `catch`. Result: 16 of 16 pass. The `catch` mutation leaks the raw jose error text, which is exactly the failure mode D004 and D007 forbid.

Fix: assert `{ error: "unauthorized" }` in every rejection test.

### F4 — optional — claim boundary sub-conditions are untested (R14)

Three sub-conditions of the claim guard have no test: `merchantId.length === 0`, `typeof exp === "number"` for a non-number `exp`, and the `typeof subscriberId === "string" && length > 0` filter.

Mutations: remove the empty-string check → 16 of 16 pass. Replace the subscriber filter with a lax assignment → 16 of 16 pass.

Impact is low: only a secret holder can sign such a token. The empty-string case would set the tenant scope to `""`, and a numeric `subscriberId` would enter `req.auth` typed as a string. Both are cheap to close.

Fix: three assertions. Empty-string `merchantId` → 401. `exp` as a string → 401. Numeric `subscriberId` → 200 with `{merchantId}` only.

## Recorded evidence for the passing rows

- R1/R2: `npm test` = 3 files, 16 tests, 172 ms. Second run after `npm run build` = 16 tests, so `dist/tests` stays out of collection (cycle-2 fix holds).
- R4: `npm run lint` exits 0. The single info finding is `src/routes/orders.ts:11` string concatenation — the intentionally buggy snapshot, accepted until task 7.
- R15: removing the `JWT_SECRET` guard or the `DATABASE_URL` guard makes the matching bootstrap test fail with "promise resolved instead of rejecting". Both guards are non-vacuous.
- R17: expiry is relative (`1h`, `-1s`), never a fixed timestamp. `tests/setup.ts` sets placeholder env only; no socket is opened.
- R18: removing `"charset.unsupported": 415` from `src/app.ts` makes the new test report `expected 500 to be 415`.

## Decision log rows checked

- D001 (subscriber-scoped HS256 JWT, `merchantId` required, `subscriberId` optional): implemented and covered, except the HS256 pin test (F2).
- D004 (validate both boundaries, fail closed): F3 shows the fail-closed body is unasserted on two branches.
- D005 (jose for JWT): used; `jwtVerify` with a pinned algorithm list.
- D007 (generic error contract, details server-side only): F3 and F1 conflict with the intent until the tests assert them.
- D012 (`src/middleware` placement, domain free of express): the middleware imports express types only; the folder rule holds.

No decision-log conflict found.

## Limits

- Coverage percentage was not measured: no coverage provider is installed, and adding one is out of scope for a review.
- Role wiring is confirmed only against a local probe app (`tests/auth.test.ts`). The real `/v1` mount point arrives in task 7 (R20).
- The mutations are single-point edits. A combined regression (for example, a rewritten guard function) is not modelled.
- Untracked sibling review reports in `changes/part-1-orders-fix/reviews/` were not read, to keep this review independent.

Navigation: origin [T6ff1c7d2/3539aed9 main](cmux://workspace/b82d92d2-d0f7-4581-b5b5-eddede734451/surface/59b1ca8c-79f2-4651-a910-af723c520e95); return with `/cmbk` or Ctrl+Alt+B.