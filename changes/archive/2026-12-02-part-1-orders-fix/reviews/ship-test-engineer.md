# Ship review — test engineering: complete change `part-1-orders-fix`

reviewed: `d78eb51..39b50d0` (final tree) | reviewedBy: test-engineer (ship) |
decisionLog: D001–D016 checked, load-bearing D001, D003, D004, D005, D007, D011, D015,
D016 | window: 2026-12-02 11:49Z–12:10Z | recheckCondition: any change to `src/`,
`tests/`, `vitest.config.mts`, `db/init.sql`; any new or amended delta scenario under
`changes/**/specs/`; the row schema, the status allowlist or the error contract changes;
a real-DB integration test replaces the mocked pool; Playwright lands with the Part 2 UI.

Window note: the reviewed range is `d78eb51..39b50d0`. A ship C4 remediation commit
(`694f2de`, idle pg-pool error listener + `tests/db.test.ts` + amended `tenant-auth`
delta + D017) landed while this review was running, so the rows below judge `39b50d0`
and row T9 records what was verified on `694f2de` afterwards.

## Verdict

**PASS** — every required row is green on the final tree. The 50-test suite is green in
both orders (test alone, build-then-test), every delta scenario across the three
capabilities maps to at least one test that fails when the behaviour changes, and all
four required spot-mutations (algorithms pin, `.int()`, repository guard, `requireAuth`)
kill the suite. The three known-unpinned clauses are recorded in `tasks.md` and their
records were verified, not re-blocked.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| T1 | Full gate suite on a clean copy of the final tree | typecheck, lint, test, build each exit 0; 5 files / 50 tests pass | required | evaluated | PASS |
| T2 | Build-then-test order (cycle-2 failure mode) | `build` then `test` exits 0; `dist/tests/*.test.js` exists but is not collected | required | evaluated | PASS |
| T3 | Claimed composition | 17 auth + 3 bootstrap + 6 app + 9 repo + 15 route = 50 | required | evaluated | PASS |
| T4 | Every delta scenario pinned (3 capabilities, 11 scenarios) | each scenario has a named test in the final tree (map below); no gap | required | evaluated | PASS |
| T5 | Assertions read the spec criterion | status codes, exact generic bodies, absence of leaked values, scope argument handed to the repository, parameter binding | required | evaluated | PASS |
| T6 | Testing Strategy edge cases | empty / array / unknown status, injection, expired + tampered token, cross-tenant, pool rejection, malformed rows incl. float, unset env, encoding failures: all covered | required | evaluated | PASS |
| T7 | No existing test weakened across history | `git log -p` over `tests/`, `vitest.config.ts`, `vitest.config.mts`: every removed assertion is replaced by a stronger one | required | evaluated | PASS |
| T8 | Determinism | 8 shuffle seeds, a TZ override, 3 repeat runs: 50/50 each; no clock, network or sleep dependence | optional | evaluated | PASS |
| M1 | Probe: drop `algorithms: ["HS256"]` | suite fails | required | evaluated | PASS |
| M2 | Probe: drop `.int()` from the row schema | suite fails | required | evaluated | PASS |
| M3 | Probe: disable the repository scope guard | suite fails | required | evaluated | PASS |
| M4 | Probe: remove `requireAuth` from the route | suite fails | required | evaluated | PASS |
| M5 | Probe: scope from `req.query.merchantId` instead of `getAuth` | suite fails | optional | evaluated | PASS |
| M6 | Probe: drop the row `safeParse` | suite fails | optional | evaluated | PASS |
| M7 | Probe: revert the route log to the whole driver error | suite fails | optional | evaluated | PASS |
| M8 | Probe: make `/healthz` touch the database | liveness test fails | optional | evaluated | PASS |
| R1 | Record exists: app-handler 500 log shape unpinned | `tasks.md` Fix R2 acceptance and cycle-3 recheck carry both state it | required | evaluated | PASS |
| R2 | Record exists: `request.aborted` map entry cosmetic and unpinned | `tasks.md` cycle-3 recheck carry states it | required | evaluated | PASS |
| R3 | Record exists: route try/catch structure unpinned | `tasks.md` Fix T2 closure records indirect coverage; `reviews/task-7-fix-t6-recheck.md` F4 states "stays unpinned" | required | evaluated | PASS |
| N1 | Testing Strategy wording "object" status | object-shaped status answers 400 with zero repository calls; no named test | optional | evaluated | PASS |
| N2 | Bootstrap message assertion narrowed to the `JWT_SECRET` prefix | guard removal still fails the test | optional | evaluated | PASS |
| N3 | Privacy of test files | no absolute paths, usernames or addresses in `tests/`, `vitest.config.mts` | required | evaluated | PASS |
| T9 | Post-window commit `694f2de` (observed, outside the reviewed range) | gates green, 51/51 in both orders, 12 scenarios mapped, pool listener mutation kills its test | optional | evaluated | PASS |

### Probe results (final tree)

| Probe | Mutation | Result |
|-------|----------|--------|
| M1 | `jwtVerify(header.slice(7), key)` without the options object | 1 failed / 49 passed — "rejects HS512 signed with the SAME secret" |
| M2 | `total_cents: z.number()` | 1 failed / 49 passed — "fails closed on a float total_cents" |
| M3 | repository guard body disabled (`if (false)`) | 6 failed / 44 passed — every scope-rejection test |
| M4 | `router.get("/orders", async …)` | 5 failed / 45 passed — the 401 test plus all scope assertions |
| M5 | `const scope = { merchantId: String(req.query.merchantId) }` | 3 failed / 47 passed |
| M6 | row validation replaced by a pass-through | 4 failed / 46 passed — all malformed-row tests |
| M7 | `console.error(err)` | 1 failed / 49 passed — the message-only log assertion |
| M8 | `await pool.query("SELECT 1")` inside `/healthz` | 1 failed / 49 passed — the liveness test |

## Findings

None required. The change ships.

### Notes — no action

- **N1** The Testing Strategy names "object" status, and the delta spec says "non-string".
  Bracket-key probes (`status[$ne]=paid`, `status[0]=paid`, `status]=paid`, `status[]=paid`)
  all answer 400 `{"error":"invalid status parameter"}` with no repository call: the value
  never reaches the validator as an object under Express 5's default query parser. The
  array case is the tested non-string class, as `reviews/task-7-test-engineer.md` F5
  already recorded.
- **N2** Commit `3a88651` narrowed one bootstrap expectation from `"JWT_SECRET is not set"`
  to the prefix `"JWT_SECRET"`, in the same commit that added the short-secret test. The
  behaviour stays pinned: deleting the guard makes the import resolve, and
  `rejects.toThrow` fails.
- **N3** `tests/orders-repo.test.ts` pins the exact SQL text. That is white-box by design
  and matches the task-6 acceptance ("test asserts SQL text + values"); the all-calls loop
  is what closes the "no scope-less query path" clause.
- The three unpinned clauses (R1–R3) are structure and log shape with no reachable
  trigger. They are recorded, they are **not** claimed as covered, and this review does
  not re-block them.

## Decision-log rows checked

| ID | What the tests confirm |
|----|------------------------|
| D001 | HS256 subscriber-scoped JWT, required `merchantId`, optional `subscriberId`: valid, expired, wrong-secret, HS512-with-same-secret, missing-claim and non-string-claim cases |
| D003 | Scope required by type (`@ts-expect-error` + the typecheck gate) and by the runtime guard; every call uses the static scoped SQL |
| D004 | Request boundary (400) and response boundary (500 fail-closed) both pinned, including the float and empty-id cases |
| D005 | The stack under test is jose + zod + pg (mocked) + Vitest + supertest; no other library appears in `tests/` |
| D007 | Allowlist `pending/paid/refunded/cancelled`; 400 for invalid input; generic 500 for DB failure and malformed rows |
| D011 | The reads-bypass-service comment is present in `src/routes/orders.ts`; the route test asserts route → repository directly |
| D015 | `src/validation.ts` holds both boundary schemas and is exercised by both route and app tests |
| D016 | `/healthz` answers 200 `{ "status": "ok" }` without a token; `/v1/orders` still answers 401 without one |

## Scenario → test map

| Capability | Scenario | Pinning test(s) |
|------------|----------|-----------------|
| health | unauthenticated probe | `tests/app.test.ts` "serves an auth-free liveness probe (health spec, review F1)"; the "no data access" clause is pinned by probe M8 |
| health | data routes stay guarded | `tests/orders-route.test.ts` "rejects an unauthenticated request with 401 before any query"; probe M4 |
| tenant-auth | valid token | `tests/auth.test.ts` "accepts a valid merchant-scoped token and exposes req.auth" and "passes subscriberId through when present (Part 2 headroom)" |
| tenant-auth | rejected token (missing header, bad signature, expired, missing merchantId) | `tests/auth.test.ts` "rejects a missing Authorization header", "rejects a token signed with the wrong secret", "rejects an expired token", "rejects a token without the merchantId claim" — all through `expectRejected()` (401 + generic body + handler not called) |
| tenant-auth | client-supplied merchant id ignored | `tests/orders-route.test.ts` "ignores a client-supplied merchantId (trusted scope only)"; probe M5 |
| orders-api | scoped result | `tests/orders-route.test.ts` "returns validated rows scoped to the authenticated merchant"; `tests/orders-repo.test.ts` "binds merchant_id and status as parameters and returns rows" |
| orders-api | injection attempt | `tests/orders-route.test.ts` "rejects an injection payload with 400 before any query"; `tests/orders-repo.test.ts` "binds an injection payload as a value, never into SQL text" |
| orders-api | invalid status | `tests/orders-route.test.ts` "rejects a missing status with 400", "rejects an empty status with 400", "rejects a repeated status (array) with 400", "rejects an unknown status with 400" — all assert zero repository calls |
| orders-api | missing scope | `tests/orders-repo.test.ts` "cannot be called without merchantId (type-level AND runtime, D003)", "rejects a null scope at runtime", "rejects a non-string merchantId without coercing", "rejects an inherited merchantId"; the type half is enforced by the typecheck gate; probe M3 |
| orders-api | database rejects | `tests/orders-route.test.ts` "maps a repository rejection to a generic 500 without internals" (generic body, no leaked SQL text, message-only log) |
| orders-api | malformed row | `tests/orders-route.test.ts` "fails closed on a malformed row (wrong type), leaking no data", "…on a row with an unknown status", "…on a row with an empty id", "…on a float total_cents (integer clause, review T6)" |
| orders-api | empty result | `tests/orders-route.test.ts` "returns an empty list when the merchant has no matching orders" |

## Evidence

- Judged the final tree at `39b50d0`, 19 commits from `d78eb51`. Read first:
  `changes/part-1-orders-fix/proposal.md`, `tasks.md` (all tasks plus the Testing
  Strategy), the three delta specs (`changes/part-1-orders-fix/specs/{tenant-auth,orders-api,health}/spec.md`),
  `docs/decision-log.md` (D001–D016), and the prior per-task reports in
  `changes/part-1-orders-fix/reviews/`.
- Gate run on a clean out-of-tree copy of commit `39b50d0` (`git archive HEAD`, so no
  working-tree edits can leak in), dependencies linked, `dist/` absent at the start:
  typecheck exit 0, lint exit 0 ("Checked 15 files", no diagnostics), test 50/50, build
  exit 0, test 50/50 again after the build with `dist/tests/*.test.js` on disk and not
  collected.
- **Moving tree, observed then committed.** While this review ran, other ship reviewers
  landed uncommitted changes in the working tree and then committed them as `694f2de`:
  an idle-pool `error` listener in `src/db.ts` with `tests/db.test.ts`, README wording,
  `docs/decision-log.md` D017, two task records, and a **broadened `tenant-auth` delta**
  (exp required, secret ≥32, trimmed ids, case-insensitive Bearer, pinned HS256, a new
  "weak secret" scenario). That commit is outside `d78eb51..39b50d0`, so T1, T3 and the
  map above count the committed 50 at `39b50d0`. Checked against the landed text and
  commit anyway (T9): `git archive 694f2de` gives typecheck 0, lint clean (16 files),
  51/51 before and after the build; the new "weak secret" scenario is pinned by
  `tests/bootstrap.test.ts` (unset and short-secret imports); every broadened
  `rejected token` variant has a test; deleting the `pool.on("error")` listener fails
  `tests/db.test.ts`; dropping `.trim()` from the merchantId claim fails "rejects a
  whitespace-only merchantId claim". The only unpinned corner in the amended wording is
  the **positive** trim case — a padded claim such as `" m-1 "` returning `"m-1"` is
  never asserted, only the whitespace-only rejection.
- Mutation probes ran one at a time on a second copy: the file was restored from a
  snapshot before the next probe, and the suite was re-run green (50/50) after the last
  restore. Probes M1–M4 are the four the ship gate requires; M5–M8 are additional.
- Determinism: shuffle seeds 1, 3, 7, 11, 42, 99, 123, 2024 and `TZ=Asia/Tokyo` all give
  50/50; three consecutive default runs give 50/50. Tokens use relative expiry, the pool
  and the history are mocked, no `setTimeout`, no network call, no fixture file.
- History: every commit that touched `tests/`, `vitest.config.ts` or `vitest.config.mts`
  was read as a patch (`97ad65c`, `16f8e94`, `06c7fac`, `73c3aea`, `3a88651`, `a3ef176`,
  `be48141`, `09d8c72`, `6f26aee`, `5699fb5`, `b84698d`). Test count only grows
  (16 → 23 → 30 → 32 → 46 → 47 → 48 → 50).
- All scratch copies were deleted after the review. This review modified no tracked file
  in the repository, and the shared container stack was not started, stopped, rebuilt or
  queried.