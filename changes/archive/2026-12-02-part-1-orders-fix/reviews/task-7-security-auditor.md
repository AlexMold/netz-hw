# Task 7 — security audit: fixed GET /v1/orders (D001/D003/D004/D007, risk high)

reviewed: `09d8c72` (range `be48141..09d8c72`, 5 files, +228/−10) | reviewedBy: security-auditor |
decisionLog: D001, D003, D004, D007 (load-bearing); D005, D011, D012, D014, D015, D016 read |
window: 2026-12-02 11:16Z–11:34Z |
recheckCondition: any change to `src/middleware/auth.ts`, `src/repositories/orders.ts`,
`src/validation.ts`, `src/routes/orders.ts` or `src/app.ts`; a second route mounting `listOrders` or
`requireAuth`; the status allowlist or the row schema changes; Part 2 adds a write path that reuses
the route catch-block logging; HEAD moves past `6f26aee`.

## Method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md` (task 7,
acceptance, evidence line), both delta specs (`specs/orders-api` — all five requirements,
`specs/tenant-auth` — "trusted scope only"), `docs/decision-log.md` (D001, D003, D004, D007),
`CONTEXT.md`, the diff, then full files at `09d8c72`: `src/routes/orders.ts`, `src/validation.ts`,
`src/app.ts`, `src/middleware/auth.ts`, `src/repositories/orders.ts`, `src/db.ts`,
`tests/orders-route.test.ts`, `tests/auth.test.ts`, `tests/setup.ts`, `docker-compose.yml`,
`db/init.sql`.

Bias: disprove. The claim is that all four Part 1 defect classes are fixed on the **served** path,
so the probes went to the running containerized stack, not to the unit tests:

- live stack: compose `api` on loopback `:3000` against the seeded Postgres (three rows, two
  tenants); tokens from `npm run token` and from a hand-rolled minter (node `crypto` only) that can
  emit shapes a real signer would never produce — HS512 with the same secret, `alg: none`, no `exp`,
  string `exp`, array/object/numeric claims, zero-width and SQL-shaped claim values.
- 500 paths: a second instance of the shipped `dist/` build pointed at (a) a scratch Postgres whose
  `orders.total_cents` is `text` and that carries a row with an unknown status and a row with an
  empty id, (b) a dead port for the driver-error branch. `log_statement=all` was enabled on the
  scratch database, so the SQL text and the bind parameters are the ones the server actually
  received.
- cleanup: the scratch container and processes were removed; the compose stack was not restarted,
  rebuilt or re-seeded by this audit, and no schema or row was written to it. `git status --short`
  is clean apart from this report.

Probe count: ≈135 (≈40 status/query shapes, ≈30 token/header shapes, 16 tenant×status cells, 10
path/method variants, 8 hostile repository scopes, 5 forced-500 probes, plus body/header edge cases).

**State change during the audit (affects attribution, not the checks).** HEAD advanced from
`09d8c72` to `6f26aee` ("auth-free /healthz liveness probe", code-reviewer C8 remediation) at
11:21:17Z while these probes were running, and the api container was recreated at 11:20:53Z. Probes
before that instant hit the `09d8c72` image, probes after it hit the `6f26aee` image; the eight
core cells (401 without a token, m-1/m-2 isolation, client-supplied `merchantId`, injection status,
object status, HS512 confusion, forged signature) were re-run on the new image and answered
identically. One finding below (F2) was raised live against `09d8c72` and is already closed at
`6f26aee`; it is recorded so the assembler does not charge it twice and so the record shows the
observed red state.

## Security checks

| Check | Subject | Criterion | Requirement | State |
|---|---|---|---|---|
| S1 | Whole diff (5 files) | No secret, key or token is committed | required | evaluated — pass: added lines contain no literal credential — the only secret references are `process.env.JWT_SECRET` (`src/routes/orders.ts` imports nothing secret-bearing; the test file reads the env var that `tests/setup.ts` bootstraps). A scan of added lines for `secret`/`token`/`key`/`password`/`Bearer`/`AKIA`/`ghp_`/`BEGIN … PRIVATE KEY` shapes returns only call sites and test fixtures; a 32+-char high-entropy string scan of the added lines returns nothing. `package.json`, `package-lock.json`, `.env*`, `docker-compose.yml` are not in the range |
| S2 | `src/validation.ts`, `src/repositories/orders.ts:26-29`, `src/routes/orders.ts:12` | User input never reaches SQL, a shell or a URL unparameterized | required | evaluated — pass: the only SQL in `src/` is one static literal with `$1`/`$2`. With `log_statement=all` on a real Postgres the server received exactly `execute <unnamed>: SELECT id, total_cents, status FROM orders WHERE merchant_id = $1 AND status = $2` with `DETAIL: parameters: $1 = 'm-1', $2 = 'paid'` — no interpolation, no second statement. 23 hostile status values (`' OR '1'='1`, double-encoded `%2527…`, `'; DROP TABLE orders;--`, `'--`, stacked `pg_sleep(3)`, `UNION`-shaped, NUL-prefixed/suffixed, wildcards `%` and `_`, `*`, `1=1`, `__proto__`, `constructor`, `toString`, case-flipped `PAID`, padded, 5000-char, zero-width infix) all returned 400 before the repository, and no statement for any of them appears in the database log. The allowlist is the enum at the boundary, so even a hypothetical miss is still bound as a value. No shell, no URL and no template construction in the changed code |
| S3 | `src/routes/orders.ts:11`, `src/middleware/auth.ts`, `src/repositories/orders.ts` | New endpoints and data access carry a permission check; no client-sent id is trusted | required | evaluated — pass: the only new surface is the route, and `requireAuth` is mounted on it before any parse. Live: no token / empty `Bearer` / no scheme / `Basic` / double space / expired / no `exp` / string `exp` / no `merchantId` / empty / whitespace / array / object / numeric `merchantId` / wrong secret / HS512 with the same secret / `alg: none` / garbage / truncated → 401 with `{"error":"unauthorized"}` and no handler effect, and a duplicate `Authorization` header (valid + forged) → 401, i.e. no "last header wins" acceptance. Client-supplied scope is ignored: `?merchantId=m-2` on an m-1 token returns m-1's row, `?subscriberId=s-9` changes nothing. Route matching cannot strip the guard: `/V1/ORDERS`, `/v1/orders/` → 401, `/v1//orders`, `/v1/x/../orders`, `/v1/./orders` → 404, `HEAD` → 401. Tenant isolation on the real database: m-1 sees `o-1`/`o-2`, m-2 sees `o-3`, and no status value returns another tenant's row. The repository guard was driven directly against the scratch database and threw before any query for `undefined`, `{}`, `""`, `"  "`, an inherited `merchantId`, a number and `null`. `headersSent`: `09d8c72` guarded only the app-level handler (O3 carry) — the route catch could double-write, but only after a mid-response failure, and Express's default handler closes the socket; `6f26aee` adds the route-level guard. Not live-reachable on either build, so verified by inspection only. See F2 for the collateral defect this permission check caused |
| S4 | `src/routes/orders.ts:22-36`, `src/app.ts:8-29`, whole diff | No PII or credential in logs; no data to a third party without consent | required | evaluated — pass on the criterion, one optional finding (F1): the row-validation branch logs `path` + `code` only — forced 500 on a text-typed `total_cents` logged `order row validation failed [ { path: [ 0, 'total_cents' ], code: 'invalid_type' } ]` with no row value, and rows with an unknown status or an empty id produced the same value-free shape. After ≈135 probes the api container log holds a single line (the startup banner) and zero matches for order ids, amounts, merchant ids, JWTs or `postgres:postgres`. 500 bodies are `{"error":"internal error"}` in both branches (driver error and malformed row), with no SQL, stack, driver field or table name. The changed code makes no outbound call, imports no HTTP client, and the three runtime dependencies (`jose`, `zod`, `pg`) have no telemetry path; `jwtVerify` is called with an opaque key, so `jku`/`x5u`/`kid` in a token header cannot trigger a key fetch. Residual: the driver-error branch logs the whole error object (F1) |
| S5 | `package.json`, `package-lock.json` in `be48141..09d8c72` | Every new dependency is pinned and free of known CVEs | required | evaluated — pass: zero dependency change — neither file is in the diff. Versions resolved by the lockfile and used by the new code: `express` 5.3.0, `jose` 6.2.19, `zod` 4.6.7, `pg` 8.23.1. `npm audit --omit=dev` on the installed tree: 0 advisories (0 info/low/moderate/high/critical) — supporting context, not the gate |
| S6 | File and network surfaces of the changed code | Uploads, path handling and outbound calls are validated | notApplicable | notApplicable — the changed code takes no upload, builds no path, reads no file and makes no outbound call. A grep of `src/` for `fs`, `readFile`, `writeFile`, `createReadStream`, `path.`, `multer`, `formidable`, `fetch(`, `axios`, `http.request`, `https.request`, `child_process`, `exec(`, `spawn(`, `eval(`, `new Function` returns nothing; the only I/O is the parameterized `pg` query behind the pool |

## New optional findings

### F1 — `src/routes/orders.ts:34`: the catch block logs the whole driver error object

`console.error(err)` receives the error as-is. Today that is a `pg` connection or protocol error
(`code`, `errno`, `syscall`, `address`, `port`, plus a stack); none of the reachable branches can
carry a column value, because the query is a parameterized `SELECT` with two `text` comparisons and
no cast, so there is no constraint or cast error whose `detail` would echo a value. The leak surface
is therefore empty **now**, and it is not empty by design: the previous review recorded this as a
forward carry ("the task 7 handler should log the error code and message instead of the whole
object when the error comes from the driver"), and task 7 did not pick it up. Part 2 adds write
paths (`cancellation_attempts`, unique `(merchant_id, idempotency_key)`), where a `23505` error does
carry key values in `detail` — the same catch shape would then write tenant data into the logs.

Fix is one line per branch: log `{ code: err?.code, message: err?.message }` and drop the object.
Optional for Part 1; it should land before the first write path, not after.

### F2 — compose api healthcheck probed the route this commit put behind auth (closed at `6f26aee`)

Live on the `09d8c72` image: `docker ps` reported the api `Up (unhealthy)`, `FailingStreak` 14, and
the health log held repeated `wget: server returned error: HTTP/1.1 401 Unauthorized` for the
compose probe target `/v1/orders?status=paid`. The permission check is correct; the probe was the
thing that trusted an unauthenticated endpoint. Consequence is operational, not a data exposure:
`docker compose up --wait` fails, the checkpoint after tasks 5–7 reports red while the API serves
correctly, and Part 2 could not use `depends_on: api: service_healthy`. Recorded here because it is
the security change that caused it — the same defect is code-reviewer C8/F1, and it is already
remediated at `6f26aee` (auth-free `/healthz`, D016). Verified on the current image: `/healthz` →
200 `{"status":"ok"}`, `/v1/orders` without a token → 401, api `healthy`. No action requested; see
the delta section below for the security reading of the new endpoint.

## Attack probes (abridged)

| Probe | Expected | Observed |
|---|---|---|
| m-1 token, each of the four statuses | only m-1 rows | `o-2` (pending), `o-1` (paid), `[]`, `[]` |
| m-2 token, each of the four statuses | only m-2 rows | `[]`, `o-3`, `[]`, `[]` |
| m-1 token + `?merchantId=m-2` | client id ignored | `o-1` returned, scope stayed m-1 |
| m-1 token + `?subscriberId=s-9`, GET with a JSON body carrying `merchantId` | body and query ids ignored | `o-1`; no body-driven scope |
| status `' OR '1'='1` (raw, single- and double-encoded) | 400, no query | 400; no statement in the database log |
| status `'; DROP TABLE orders;--` | 400, table intact | 400; seed rows unchanged |
| status `%`, `_`, `*`, `1=1`, `paid'--`, `paid' OR '1'='1` | no wildcard or clause injection | 400 all |
| status with NUL prefix/suffix, trailing/leading space, `PAID`, 5000 chars, zero-width infix | 400 | 400 all |
| `?status=paid&status=refunded` (array), `?status[a]=paid`, `?status[]=paid`, `?status[length]=1` | 400, no object coercion | 400 all |
| `?__proto__[status]=paid`, `?status=paid&__proto__[polluted]=1`, `?status=paid&constructor[prototype][polluted]=1` | no prototype pollution | 400 / 200 with normal payload / 200; next request normal. Express 5's default `query parser` is `simple` (`node:querystring`, no nested objects), so the polluted key is a literal string and `z.object` strips it |
| status claim value `__proto__`, `constructor`, `toString` in the token | no prototype lookup | 200 `[]`, no crash, next request normal |
| Forged signature, HS512 with the same secret, `alg: none`, truncated token, garbage | 401 | 401 all |
| Expired, no `exp`, string `exp` | 401 | 401 all |
| Claim `merchantId`: `""`, `"   "`, `["m-1"]`, `{"$ne":null}`, `1`, absent | 401 | 401 all |
| Claim `merchantId`: `"m-1'--"`, `"m-1' OR '1'='1"` | no rows | 200 `[]` — bound as a value, no SQL effect |
| Claim `merchantId`: `" m-2 "` | trimmed to `m-2` | 200 `o-3` (accepted state, see below) |
| Claim `merchantId`: `"m-1\u200b"` | no rows | 200 `[]` (accepted state, see below) |
| Claim `subscriberId`: array / object | dropped, no effect | 200, scope still merchant-only |
| Token with a 10-year `exp` | accepted (no lifetime cap today) | 200 — recorded as an accepted deferral |
| Header `Bearer` / `bearer` / `Bearer  ` / without scheme / `Basic` / duplicate / 20 KB | 401 or 431, never a bypass | 401, 401, 401, 401, 401, 401, 431 (empty body) |
| Path `/V1/ORDERS`, `/v1/orders/`, `/v1//orders`, `/v1/x/../orders` without a token | no route bypass | 401, 401, 404, 404 |
| Repository scope: absent, `{}`, `""`, `"  "`, inherited, `1`, `null` | throw before any query | threw in all 7 |
| Row `total_cents` as text / unknown status / empty id | generic 500, no data | 500 `{"error":"internal error"}`; log carries `path` + `code` only |
| Pool query rejects (dead port) | 500 without internals | 500 `{"error":"internal error"}`; log holds the driver error object (F1) |
| Malformed JSON / 200 KB body / `charset=klingon` on a write method | 400 / 413 / 415, generic bodies | 400, 413, 415 — no stack, no parser internals |
| 404 path reflection `/<script>alert(1)</script>`, `/"><h1>x` | no reflected script | Express re-encodes the path in the message (`%3Cscript%3E`), no HTML injection |

## Delta observed after the assigned diff (`6f26aee`, not part of this review's scope)

`6f26aee` adds an endpoint, so it changes S3's subject. Probed read-only on the current image:
`GET /healthz` → 200 `{"status":"ok"}` (also on `/healthz/`), static body, no tenant data, no
request input, no database call in the handler (registered before `express.json()` and before the
router), and it does not weaken the data route (`/v1/orders` without a token is still 401, m-1/m-2
isolation unchanged). Auth-free liveness is the correct shape; the only residual is that a
liveness-only probe cannot tell a working database from a broken one, which D016 already records as
a Part 2 readiness decision. The same commit's route-level `headersSent` guard closes the
double-write path noted under S3.

## Known accepted state (not findings)

- **Dev-placeholder `JWT_SECRET` in `docker-compose.yml`** (`dev-only-placeholder-secret-change-me`,
  36 chars, above the middleware's 32-char floor). Documented in the file, README warning is task 8.
  It is a real credential-shaped constant in a committed file — acceptable only because the value is
  a placeholder and the compose stack is loopback-bound; task 8 must not lose the warning.
- **No `LIMIT`/`ORDER BY` on the listing** (Part 2 carry, webperf O2): the response size is bounded
  by the tenant's data, not by the code. No tenant-crossing risk; availability risk only.
- **Zero-width and blank-looking ids pass the auth guard and match no rows** (Part 2 carry, task-5
  N1 / task-6 N3): live `m-1\u200b` → 200 `[]`, fail closed in the sense that nothing leaks, not in
  the sense that the id is rejected. A shape rule (`^[A-Za-z0-9_-]{1,64}$`) in one place closes
  this and the merchantId claim-length question together.
- **No `iss`/`aud` and no maximum token lifetime** (task-5 F3 deferral): a 10-year token is
  accepted today. Live-confirmed; decide before Part 2.
- **Dev minter refuses `NODE_ENV=production`** — verified live (`npm run token` with
  `NODE_ENV=production` exits with the refusal message). It is still compiled into the runtime
  image; harmless, because anyone who can run it inside the container can read the signing secret
  anyway, and it refuses to run under the image's `NODE_ENV`.
- **No rate limiting on 401s.** Not a spec requirement; the signature is HMAC-SHA256 over a 256-bit
  key, so guessing is not the attack. Worth a Part 2 note if the token ever becomes
  password-derived.
- **Low-priority hardening, pre-existing, no action for Part 1:** `X-Powered-By: Express` is still
  emitted and there is no `X-Content-Type-Options: nosniff`. Responses carry no `Cache-Control`,
  which is RFC 9111-conformant for an `Authorization` request (a shared cache must not store it),
  but `no-store` would state the intent for tenant data.

## Notes

- The `D011` comment required by the task is present at `src/routes/orders.ts:8-10`, and the read
  path still touches only the repository — no route imports the pool, so D003 holds at application
  level for this surface (the task-6 S9 gap is closed by this diff).
- The row schema returns a stripped object, not the database row: even if the query grew a column
  later, `merchant_id` would not reach a client through this route. Explicit three-column `SELECT`
  plus `z.object` stripping is defense in depth here, not redundancy.
- `tests/orders-route.test.ts` mocks the repository, so no test can reach a real database; the
  live evidence in this report is the independent confirmation that the tested behavior is the
  served behavior.
- All four defect classes claimed by the task were reproduced as fixed on the served path, and none
  of the ≈135 probes produced tenant-crossing data, an unhandled rejection, a database statement
  built from a value, or an internal detail in a response body.

## Verdict

**DEGRADE** — every required check is `evaluated` and green (S6 is `notApplicable` with evidence);
no required check failed and nothing in the diff is exploitable. The four Part 1 defect classes are
fixed on the served path, proven against the running container and a real Postgres rather than
against the mocks: the only SQL is a static literal with two bind parameters, the database log shows
`$1`/`$2` and the parameter values separately, 23 hostile status values and 18 hostile token shapes
were rejected before any query ran, scope came from verified claims in every cell of the
tenant×status matrix and never from the client, and both 500 branches answered with a generic body
while the logs stayed free of row values.

The verdict is DEGRADE, not PASS, for one open optional finding: F1 (the route catch logs the whole
driver error object — cheap to fix, harmless on the read path, and it becomes a real leak surface
when Part 2 adds constraint errors to the same catch block). F2 (the healthcheck probing the
auth-guarded route) was raised live against `09d8c72` and is already closed at `6f26aee`; it is
recorded for attribution, not for action.

Decision-log rows checked: D001, D003, D004, D007 (load-bearing for this audit), plus D005, D011,
D012, D014, D015, D016 (read for consistency; D015/D016 land in `6f26aee`, after this diff).