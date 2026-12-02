# Task 5 — Fix T2 recheck, cycle 1

reviewed: 3a88651 | reviewedBy: test-engineer | decisionLog: D001, D004, D005, D007, D012 | window: 73c3aea..3a88651 | cycle: 1/3 | recheckCondition: re-run C4-C14 after any change to `src/middleware/auth.ts` rejection branches, to the claim guard, or to `tests/auth.test.ts`; re-run C1-C3 after any change to `vitest.config.mts` or `package.json` scripts.

## Verdict

**DEGRADE** — F1, F2 and F3 are lifted. Every required mutation probe now fails the suite. One optional row fails (C11): the string-`exp` test passes for library reasons, so it does not pin the `typeof exp !== "number"` guard line. No required row fails and no new required gap appeared.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| C1 | Gate suite on an out-of-tree copy | `typecheck`, `lint`, `test`, `build` exit 0; 23 tests pass | required | evaluated | PASS |
| C2 | Test composition | 17 auth + 3 bootstrap + 3 app = 23 | required | evaluated | PASS |
| C3 | Build-then-test order | `build` then `test` exits 0; `dist/tests` is not collected | required | evaluated | PASS |
| C4 | F1, handler non-invocation | `next()` after every 401 fails 12 rejection tests | required | evaluated | PASS |
| C5 | F1, probe non-vacuous | Valid-token test asserts the handler ran once | required | evaluated | PASS |
| C6 | F2, algorithm pin | Removing `algorithms: ["HS256"]` fails the HS512 test (200, expected 401) | required | evaluated | PASS |
| C7 | F3, claim-branch body | A claim-branch body that names the failing claim fails 5 tests | required | evaluated | PASS |
| C8 | F3, catch-branch body | A catch-branch body with the raw jose error fails 5 tests | required | evaluated | PASS |
| C9 | F4, empty `merchantId` | Removing the emptiness check fails 4 tests | optional | evaluated | PASS |
| C10 | F4, whitespace `merchantId` | Removing the trim fails the whitespace test | optional | evaluated | PASS |
| C11 | F4, string `exp` | Removing `typeof exp !== "number"` leaves the string-`exp` test green | optional | evaluated | FAIL |
| C12 | F4, non-string `subscriberId` | A lax assignment fails the drop test | optional | evaluated | PASS |
| C13 | F4, lowercase bearer | Restoring a case-sensitive check fails the lowercase test | optional | evaluated | PASS |
| C14 | F4, short secret | Removing the 32-char guard fails the bootstrap test | optional | evaluated | PASS |
| C15 | Minter hardening | Production refusal, short-secret refusal, merchant trim confirmed by execution | optional | evaluated | PASS |
| C16 | Deferred items recorded | Deferral line in `tasks.md`, task 8 carry, live "Part 2" anchor, source findings exist | required | evaluated | PASS |
| C17 | No existing test weakened (T5) | `tests/auth.test.ts` changes are refactors and additions; no assertion removed | required | evaluated | PASS |
| C18 | Determinism | Shuffled suite twice green; expiry stays relative | optional | evaluated | PASS |
| C19 | Carry O1, 415 guard | Removing the charset mapping still fails its test (500 vs 415) | required | evaluated | PASS |
| C20 | Carry R15, import guard | Removing the `JWT_SECRET` guard fails both bootstrap tests | required | evaluated | PASS |
| C21 | Privacy and commit scope | No absolute paths or usernames in the diff; `.env` stays untracked | required | evaluated | PASS |
| C22 | Delta spec untouched | `changes/part-1-orders-fix/specs/` is unchanged by the fix | required | evaluated | PASS |

## Finding

### F1 — optional — the string-`exp` test does not pin the middleware guard (C11)

The test `rejects a non-number exp claim` expects 401 for `exp: "9999999999"`. The middleware guard is `if (!merchantId || typeof exp !== "number")`.

Mutation: change the guard to `if (!merchantId)`. Run only this test. Result: PASS. jose rejects the non-numeric claim before the guard runs. Therefore the assertion holds with or without the middleware check.

Impact is low. The system behaviour is correct today: a string `exp` returns 401. The suite still fails when the whole `exp` requirement is removed, because the no-`exp` test fails. This row fails only the narrower claim "the guard line is covered".

Fix, if wanted: mint a token whose `exp` is a string and assert 401 while the guard is absent is impossible without bypassing jose. Keep the test as behaviour coverage, and stop counting it as guard coverage. Alternative: drop `typeof exp !== "number"` and rely on jose, then delete the redundant branch.

## Evidence

Every mutation ran on a copy outside the repo tree with `node_modules` linked. The copy is deleted after the review. The repo working tree was not modified.

- C1/C2/C3: `npm run typecheck` exit 0, `npm run lint` exit 0 (1 info: `src/routes/orders.ts` string concatenation, the intentional buggy snapshot), `npx vitest run` 3 files / 23 tests, `npm run build` exit 0, then `npx vitest run` 23 tests. `dist/tests` is present after the build and not collected.
- C4: 12 rejection tests fail with `expected "vi.fn()" to not be called at all, but actually been called 1 times`. The 5 causes added in this fix are inside that set.
- C6: mutation fails `rejects HS512 signed with the SAME secret` with `expected 200 to be 401`.
- C7: mutation fails 5 claim-branch tests with `expected { Object (error) } to deeply equal { error: 'unauthorized' }`.
- C8: mutation fails 5 catch-branch tests with `expected { error: 'invalid token', …(1) } to deeply equal { error: 'unauthorized' }`.
- C15: `NODE_ENV=production` print `mint-token is a dev-only tool; refusing to run in production`. `JWT_SECRET=short` print `JWT_SECRET must be set and at least 32 characters`. `--merchant "  m-9  "` produces a payload with `merchantId: "m-9"`.
- C17: the removed lines in `tests/auth.test.ts` are the old per-test request blocks, replaced by `expectRejected`. `expectRejected` adds the body and handler assertions. `tests/bootstrap.test.ts` changed the unset-secret matcher from the full message to `"JWT_SECRET"`; the message changed, so the matcher follows the message. This is a refactor, not a hidden relaxation: the short-secret test holds the length branch (C14) and guard removal fails both tests (C20).
- C18: `--sequence.shuffle` twice, seeds `1796209114170` and `1796209114575`, 23 passed each time.
- C21: `git ls-files .env` is empty. The diff contains no local paths and no usernames. The commit also stages the four task-5 review reports and `tasks.md`. Scope note only: the reports are deliverables, so the commit is acceptable, but the message describes a code fix.

## Decision log rows checked

- D001 (subscriber-scoped HS256 JWT): the algorithm pin is now proven load-bearing (C6). `merchantId` stays required, `subscriberId` optional.
- D004 (validate both boundaries, fail closed): the 401 body and the claim guard are asserted on every branch (C7, C8, C9, C10).
- D005 (jose): unchanged; `jwtVerify` uses the pinned algorithm list.
- D007 (generic error contract, details server-side only): the leaky-body mutations now fail (C7, C8).
- D012 (`src/middleware` placement, domain free of express): unchanged by this diff.

No conflict with the decision log. Note: the 32-character secret rule is a guard, not an architecture choice, so it is recorded in `tasks.md` only.

## Cycle status

- Required rows: 17 evaluated, 0 failed, 0 notRun.
- Optional rows: 11 evaluated, 1 failed (C11), 0 notRun.
- Previous BLOCK F1, F2, F3: lifted, each by a failing mutation.
- Deferrals (C16): `iss`/`aud` and maximum token lifetime → before Part 2 (security F3); dev-secret warning → task 8 (security F4); single secret resolver → production hardening (code O1). All three are written in `tasks.md`, the referenced findings exist, and `Part 2` is a live anchor (D006, D013, D014).

## Limits

- Coverage percentage was not measured: no coverage provider is installed.
- Mutations are single-point edits. A combined rewrite of the rejection path is not modelled.
- Only `tests/auth.test.ts`, `tests/bootstrap.test.ts` and `tests/app.test.ts` were read for assertion strength. Route and repository tests arrive in tasks 6 and 7.
- `src/scripts/mint-token.ts` has no unit test. C15 used an execution probe, so the minter rows stay optional.
- The `/v1` mount of `requireAuth` is still task 7. The HTTP 401 contract is proven against a local probe app only.