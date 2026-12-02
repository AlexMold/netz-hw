# Task 6 — security audit

reviewed: `a3ef176` (range `97386e7..a3ef176`) | reviewedBy: security-auditor |
decisionLog: D003, D004, D007 (load-bearing); D001, D002, D005, D006, D011, D012, D014 read |
window: 2026-12-02 11:08Z–11:16Z |
recheckCondition: task 7 mounts `listOrders` behind `requireAuth` + zod validation; any change to
the guard, the `typeof` check, the `trim()`, the SQL literal, or the parameter array; any new caller
that builds a scope from something other than the verified auth context; Part 2 adds repository
methods — every one must carry `WHERE merchant_id = $1` and the same runtime guard.

## Method

Read first: `changes/part-1-orders-fix/tasks.md` (task 6), `proposal.md`, the delta specs
`specs/orders-api` (tenant-scoped order listing, scoped repository layer) and `specs/tenant-auth`,
`docs/decision-log.md`, the diff, `src/repositories/orders.ts`, `tests/orders-repo.test.ts`,
`src/db.ts`, `src/routes/orders.ts`, `src/middleware/auth.ts`, `db/init.sql`.

Bias: disprove the claim. The repository module was copied verbatim to a throwaway harness outside
the repo tree (diffed byte-for-byte against the source, only the `pool` import line differs) and
driven with an instrumented pool. The same module was then driven against the real Postgres in the
compose stack through the shipped `pg` driver. A second harness ran mutation probes on a copy of the
full working tree with `node_modules` linked, so the shipped Vitest config and tests were used.
Six mutations were applied to copies only. Scratch rows were written inside an uncommitted
transaction and rolled back; the table was verified back to its three seed rows. The harnesses were
deleted after the run.

Gates (executed, review only, repo unmodified):

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0; 1 info on `src/routes/orders.ts` (accepted snapshot, task 7) |
| `npm test` | exit 0; 4 files, 30 tests passed (7 of them new repository tests) |
| `git status --short` | no modified file; only untracked review reports |

Probe count: 83 (48 harness scope/status probes, 19 real-Postgres probes, 6 mutation runs, 7 live
HTTP oracles, 3 query-parser prototype probes).

## Security checks

| Check | Subject | Criterion | Requirement | State |
|---|---|---|---|---|
| S1 | Whole diff (2 files, +97) | No secret, key or token is committed | required | evaluated — pass: the diff adds one SQL string, one error message, one interface and test fixtures; a scan for `secret`/`passw`/`token`/`api key`/`AKIA`/`ghp_`/`xox[bp]-`/`sk-…`/`BEGIN … PRIVATE KEY` shapes finds nothing; `git diff 97386e7..a3ef176 -- package.json package-lock.json` is empty, so no credential-bearing config changed either |
| S2 | `src/repositories/orders.ts:22-26` | User-controllable values never reach SQL, shell or a URL unparameterized | required | evaluated — pass: one static SQL literal with `$1`/`$2`; 40 hostile status values (`' OR '1'='1`, stacked `'; DROP TABLE orders;--`, UNION, comment, `$1`, `$$…$$`, NUL, `%`, `_`, empty, array, object, number, boolean, null, undefined) and 20 hostile scopes left the SQL text byte-identical to the constant in every probe, with params exactly `[merchantId, status]`; on real Postgres every injection payload returned 0 rows (`' OR '1'='1`, `paid' OR '1'='1`, `paid' --`, `%`, `_`, merchantId `m-1' OR '1'='1`); no shell and no URL in the changed code. `status` is not allowlisted at this layer by design (D007 puts the enum at the route, task 7) and is bound as a value regardless |
| S3 | New surface of the diff | New endpoints or data access carry a permission check; no trust in a client-sent id | required | evaluated — pass: the diff exposes no route and no HTTP surface — `listOrders` is imported by its test only, so nothing user-controlled reaches it yet; the single tenant selector is `scope.merchantId`, taken from the caller's auth context, and its absence is rejected twice (type error plus runtime throw); no id is read from a request in the changed code |
| S4 | Whole diff | No PII or credential in logs; no data sent to a third party | required | evaluated — pass: no `console`, no logger call, no outbound HTTP client in either file; the only network dependency is the shared `pg` pool; the guard message is a static string with no id value in it, so a later 500 log cannot carry a merchantId from this module |
| S5 | `package.json`, `package-lock.json` in range `97386e7..a3ef176` | Any new dependency is pinned and free of known CVEs | required | evaluated — pass: zero dependency change — neither file appears in the diff; `npm audit --omit=dev` on the installed tree reports 0 advisories (0 info/low/moderate/high/critical), supporting context only |
| S6 | File and network surfaces of the changed code | Uploads, path handling and outbound calls are validated | notApplicable — the changed code opens no file, takes no upload, builds no path and makes no outbound call; its only I/O is parameterized Postgres through the existing pool |
| S7 | `src/repositories/orders.ts:15-21` | The scope guard throws before any query runs | required | evaluated — pass: 22 hostile scopes (absent, `null`, `undefined`, a bare string, an array, `""`, `"   "`, `"\t\n "`, NBSP, U+3000, BOM, number, boolean, `null` member, array member, object member with `toString`, `String` object, throwing getter) all threw with `queries=0`; the module has exactly one `pool.query` call site and it sits after the guard, with no top-level or lazy query path. Mutation proof: deleting the throw turns 4 shipped tests red; adding a silent `\|\| "m-1"` fallback turns 4 red |
| S8 | `src/repositories/orders.ts:12-27` | The layer's own contract matches its claim: `unknown[]` out, validation delegated, fail-closed | required | evaluated — pass: the function returns `result.rows` untouched; a scratch row with `status='bogus'` inserted inside an uncommitted transaction came back verbatim, which confirms no shaping — and no route consumes the function, so no client can see an unvalidated row before task 7 implements the D004 row schema. The `await` is present (Part 1 bug class b is not carried into the new layer): dropping it turns a shipped test red |
| S9 | Whole diff | D003 holds structurally, not by convention | required | evaluated — open by design, recorded: inside the repository layer there is no scope-less path — no default, no overload without a scope, no second export that queries. At application level D003 is not yet true: the accepted `src/routes/orders.ts` snapshot still calls `pool.query` directly, unauthenticated and unscoped, until task 7. That gap is task 1's deliverable and task 7's acceptance, and this diff introduces no new path of that kind |

## Mutation proof (copies only, shipped tests)

| Mutation | Expected | Observed |
|---|---|---|
| Remove the `if (!merchantId) throw` guard | empty/whitespace/absent-scope tests red | 4 failed / 3 passed |
| Remove `.trim()` on `merchantId` | padded-scope test red | 2 failed / 5 passed |
| Interpolate `status` into the SQL text (`status = '${status}'`) | parameter-binding tests red | 3 failed / 4 passed |
| Drop `await` on `pool.query` | return-value test red | 1 failed / 6 passed |
| Add a silent fallback scope (`\|\| "m-1"`) | scope tests red | 4 failed / 3 passed |
| Replace the `typeof … === "string"` check with `String(scope?.merchantId ?? "").trim()` | non-string scope test red | **7 passed — property unpinned, see N2** |

## Attack probes (abridged)

| Probe | Expected | Observed |
|---|---|---|
| `listOrders({merchantId:"m-1"}, "paid")` on real Postgres | only m-1 rows | `[o-1]` (m-2's `o-3` absent) |
| `listOrders({merchantId:"m-2"}, "paid")` | only m-2 rows | `[o-3]` |
| `listOrders({merchantId:"m-3"}, "paid")` (unknown tenant) | no rows | `[]` |
| status `' OR '1'='1`, `paid' OR '1'='1`, `paid' --` | no rows, no error | `[]`, `[]`, `[]` |
| merchantId `m-1' OR '1'='1`, `' OR '1'='1` | no rows | `[]`, `[]` |
| status `%`, `_` | no wildcard expansion | `[]` |
| status array / object / number / boolean / null | bound as a value, no SQL change | bound (`{"paid"}`, `{"a":1}`, `42`, `true`, `null`), SQL unchanged, 0 rows |
| merchantId number / boolean / array / object with `toString` / `new String(...)` | rejected, no query | threw, `queries=0` (all) |
| merchantId `""`, `"   "`, `"\t\n "`, NBSP, U+3000, BOM | rejected, no query | threw, `queries=0` (all) |
| merchantId U+200B, U+200D | rejected | **accepted, query ran → N3** |
| merchantId `"\u0000"`, `"m\u0000-1"` | rejected, or fail closed at the DB | accepted by the guard, then Postgres error `invalid byte sequence for encoding "UTF8": 0x00` — fail closed, no rows |
| scope `Object.create({merchantId:"m-2"})` | rejected | **accepted, bound `m-2` → N1** |
| scope `{}` while `Object.prototype.merchantId = "evil-tenant"` | rejected | **accepted, bound `evil-tenant` → N1** |
| scope member defined by a throwing getter | error, no query | threw `getter boom`, `queries=0` |
| scope with extra properties (`subscriberId`, `role:"admin"`) | only `merchantId` used | bound `["m-1","paid"]`, extras ignored |
| query parser `__proto__[merchantId]=…`, `constructor[prototype][merchantId]=…` | no prototype pollution | parsed to `{}`, `Object.prototype` untouched — the N1 chain has no reachable entry point today |

## New optional findings

### N1 — The guard reads `merchantId` through the prototype chain (`src/repositories/orders.ts:15-17`)

`typeof scope?.merchantId === "string"` resolves inherited properties. Two probes pass where the
contract says "non-empty merchantId in the scope": an object created with
`Object.create({merchantId:"m-2"})` binds `m-2`, and a scope built as `{}` binds whatever
`Object.prototype.merchantId` happens to be. `Object.hasOwn(scope, "merchantId")` would close both.

Reachability is not established. The auth middleware builds `req.auth` as an object literal with an
own `merchantId`, and the query parser does not pollute the prototype, so no current path lets an
attacker choose the inherited value. The finding is about the shape of a guard that D003 calls
structural: it accepts a scope object it did not build. Fix is one word plus one test
(`Object.hasOwn`); worth doing when task 7 wires the call site, because that is when the scope
object first crosses a layer.

### N2 — "merchantId must be a string, not coerced" is not pinned by any test

Mutation M4 replaces the `typeof` check with `String(scope?.merchantId ?? "").trim()` and all seven
shipped tests stay green, including the `{}` and `null` cases (both still reduce to `""`). So the
code is correct today, but the property that makes N1 impossible to widen — a non-string
`merchantId` is rejected instead of stringified — has no regression guard. One test with
`{merchantId: {toString: () => "m-2"}}` expecting a throw and zero queries would pin it.

### N3 — Zero-width and NUL ids still pass the runtime guard (`src/repositories/orders.ts:15-17`)

`trim()` removes Unicode White_Space only, so U+200B and U+200D survive into the query, and U+0000
survives the guard as well. Same character class as task 5 finding N1, now visible at the second
layer: the guard stops blank scopes but not blank-looking ones. Impact is bounded — such a value
matches no row, so the caller gets an empty list instead of an error, and a NUL id fails closed at
the database. A shape rule (`^[A-Za-z0-9_-]{1,64}$`) in one place would close N1 and N3 together and
also bound the claim length; that is more naturally decided in task 7, where the scope enters from
HTTP.

## Known accepted state (not findings)

- **Task 1's snapshot route is still the mounted one.** `GET /v1/orders?status=paid` answers 200
  with no token, and its `status` value is concatenated into SQL text. A live read-only probe with a
  syntax-breaking status (`pa'id`) rejected the query, the unhandled rejection ended the api process,
  and the compose `restart: unless-stopped` policy brought it back. The container was healthy again
  within the minute; the database was not modified (three seed rows before and after). This is the
  Part 1 defect set that task 7 rewrites, not a regression from this diff — recorded because it is
  reachable in the shared stack today.
- The repository is not mounted in any route, so its correctness is currently proven by unit tests
  and by the out-of-tree harness only.
- Row validation is deliberately absent here (D004 boundary is the route). `unknown[]` in, no
  shaping out, confirmed by the scratch-row probe.
- No dependency was added, so the lockfile question is closed by absence.

## Notes

- Live evidence for the D003 gap in S9: the api answers `GET /v1/orders?status=paid` without an
  `Authorization` header and does not filter by merchant, so cross-tenant exposure is real in the
  running stack until task 7 lands. Nothing in this diff refers to that route.
- Forward carry for task 7 (S4 adjacent, not this diff): the app-level 500 branch logs the raw
  error object. A `pg` error can carry column values in `detail` (for example a uniqueness message),
  so the task 7 handler should log the error code and message instead of the whole object when the
  error comes from the driver.
- Also for task 7: the guard error message is safe to log, but the route must not let a thrown
  guard error reach a client body — the acceptance already says generic 500.
- No repository file was modified by this audit; both harnesses lived outside the repo tree and were
  deleted. `git status --short` lists only untracked review reports from other personas.

## Verdict

**DEGRADE** — all required checks are `evaluated` and green; the only `notApplicable` row is the
file/network surface, which the changed code does not touch. The task 6 claim holds under 83 probes:
there is one SQL literal with two bind parameters and no path that builds SQL text from a value, the
scope guard throws before the query in every hostile shape tried, tenant A's call returns only
tenant A's rows against the real database, and injection payloads return nothing. The guard, the
trim, the parameterization, the `await` and the absence of a fallback scope are each pinned by tests
that turn red when the property is removed.

The verdict is DEGRADE, not PASS, because three optional findings are open: N1 (guard accepts an
inherited `merchantId`, closes with `Object.hasOwn`), N2 (the "reject, never coerce" property has no
test), N3 (zero-width and NUL ids pass the guard and fail later or return nothing). None is a
blocker for task 6 and none changes the verdict of an external reader about tenant isolation; N1 and
N3 are best closed in task 7, where the scope first arrives from HTTP.

Decision-log rows checked: D001, D002, D003, D004, D005, D006, D007, D011, D012, D014.
Load-bearing for this audit: D003 (structural tenant scoping — the check under test), D004 (validate
both boundaries, fail closed — explains why row validation is absent here), D007 (status allowlist at
the route, generic error bodies).