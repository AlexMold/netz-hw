# Task 5 — security audit: subscriber-scoped JWT auth middleware (D001, risk high)

reviewed: `73c3aea` (range `8a93526..73c3aea`) | reviewedBy: security-auditor |
decisionLog: D001, D003, D004, D005, D007 (load-bearing); D002, D006, D008–D014 read |
window: 2026-12-02 10:48Z–10:56Z |
recheckCondition: task 7 mounts `requireAuth` on `/v1/orders`, `src/middleware/auth.ts` changes,
a second token class appears (Part 2), or `JWT_SECRET` handling changes.

## Method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`,
`changes/part-1-orders-fix/specs/tenant-auth/spec.md`, `changes/part-1-orders-fix/specs/orders-api/spec.md`,
`CONTEXT.md`, `docs/decision-log.md`, the full diff, `src/app.ts`, `src/db.ts`, `src/routes/orders.ts`,
`tests/setup.ts`, `vitest.config.mts`, `.env.example`, `.gitignore`, `docker-compose.yml`.

Bias: disprove. The middleware was copied read-only to a throwaway harness outside the repo tree.
The harness linked the repo `node_modules` and used the repo `jose` and `express` versions.
Every failing mode below was fired at that harness. The harness was deleted after the run.
No repo file was edited. The shared compose stack was read only with `curl` and was left running.

Gates (executed, review only):

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0; 1 info on `src/routes/orders.ts` (accepted snapshot, task 7) |
| `npm run build` then `npm test` (this order) | exit 0; 3 files, 16 tests passed |
| `npm test -- auth` | exit 0; 11 tests passed |
| `npm audit` | 0 vulnerabilities |
| `git ls-files | grep .env` | `.env.example` only; `.env` untracked and gitignored |

## Security checks

| Check | Subject | Criterion | Requirement | State |
|---|---|---|---|---|
| S1 | Commit `73c3aea`, tracked tree | No secret, key or token in the diff or in the added files | required | evaluated — pass: `git grep` for private-key/AWS/GitHub/Slack/`sk-` shapes returns nothing; `JWT_SECRET` is read from env only (`src/middleware/auth.ts:18`, `src/scripts/mint-token.ts:11`); the only committed values are the documented dev placeholders (`.env.example`, `docker-compose.yml`, `tests/setup.ts`); no `.env`, no `dist` in the commit; no absolute path or local username in the diff |
| S2 | Smallest number of sinks | User input reaches no SQL, shell or URL sink | required | evaluated — pass: no query, no `child_process`, no `fetch`/`http` in the diff; `mint-token` argv goes into signed claims only (`src/scripts/mint-token.ts:27-29`); `--ttl` is coerced and range-checked before use (`:22-25`); `flag()` treats argv as data only |
| S3 | `src/middleware/auth.ts` | Permission check runs before data access; client-sent IDs are not trusted | required | evaluated — pass: scope comes only from verified claims (`:39-52`); `merchantId` must be a non-empty string (`:41-48`); non-string `subscriberId` is dropped (`:50`); `req.auth` is assigned by the middleware only (`:49`); `getAuth` throws when unmounted (`:61-65`, 500 verified); a forged or tampered token never reaches a handler. Known accepted state: no mount point yet, so the live route stays unauthenticated until task 7 (see F4). One optional gap: F2 |
| S4 | Logs, response bodies, third parties | No PII or credential in a log; nothing is sent to a third party | required | evaluated — pass: the middleware logs nothing; five different failure modes return one identical response (status, body and headers) — see probe table; `console.log(token)` exists only in the dev minter (`src/scripts/mint-token.ts:35`), which is its purpose and needs `JWT_SECRET`; no outbound network call in the diff |
| S5 | `package.json`, `package-lock.json` | New dependency is pinned and free of known CVE | required | evaluated — pass: the diff changes scripts only, no dependency line and no lockfile change (`git diff --stat -- package-lock.json` empty); `jose@6.2.19`, `express@^5.3.0`, `pg@^8.23.1`, `zod@^4.6.7` all landed in task 2 under D005; `npm audit` reports 0 vulnerabilities; `npm ci` uses the committed lockfile |
| S6 | File and network surfaces | Uploads, paths and outbound calls are validated, or none exist | required | notApplicable — no file read or write, no upload, no path parameter and no outbound call in the diff; the minter reads `process.argv` and env only (`src/scripts/mint-token.ts:5-12`) |

## Attack probes

Harness: `express` app with `requireAuth` on one route, `jose` signer for forgery,
`supertest` for requests. "401" below means `401 {"error":"unauthorized"}`.

| Probe | Expected | Observed |
|---|---|---|
| valid HS256 token | 200 + `{merchantId}` | 200 `{"merchantId":"m-1"}` |
| `alg=none` (empty sig, junk sig, `alg=None`) | 401 | 401 |
| `HS512` signed with the correct secret | 401 | 401 |
| `RS256` token, real RSA key | 401 | 401 |
| `HS256` signed with an RSA public key in PEM form (classic confusion) | 401 | 401 |
| payload swapped, signature kept / signature truncated / token uppercased | 401 | 401 |
| expired (-2s), no `exp`, `exp` as a numeric string | 401 | 401 |
| `merchantId` as number, object, array, boolean, null, `""` | 401 | 401 |
| `merchantId` as `" "` (whitespace only) | 401 | **200 `{"merchantId":" "}`** → F2 |
| `subscriberId` as number, object, array, `""` | 200 without `subscriberId` | 200 `{"merchantId":"m-1"}` |
| payload `__proto__` claim with a fake `subscriberId` | 200, no injection | 200 `{"merchantId":"m-1"}`; `Object.prototype` unchanged |
| `exp` 10000 days out | 401 if lifetime is bounded | **200** → F3 |
| headers: `Bearer`, `Bearer `, `Bearer  tok`, `bearer tok`, `BEARER tok`, `Bearer\ttok`, `Bearer tok extra`, `""`, absent, duplicate `Authorization` | 401 | 401 all |
| headers: leading space, trailing space (HTTP OWS, trimmed by Node before the app) | 200 | 200 |
| 5 distinct failure modes | identical response | 1 distinct response (status + body + all headers) |
| `getAuth` on a route without the middleware | fail closed | 500 `{"error":"internal error"}` |
| import with `JWT_SECRET` unset / empty | throw at import | `JWT_SECRET is not set` |
| downstream handler throws after `next()` (the `try` wraps `next()`) | error handler, no 401 mislabel, no double send | error handler reached, 500, no double send |
| token of 5 KB / 11 KB | verify or reject cheaply | 200 both |
| token of 16 KB and more | bounded before the app | `431` from the Node header cap; 43 KB gives `ECONNRESET` |
| live stack: `GET /v1/orders?status=paid` with no header and with a forged `alg=none` token | 200 buggy payload until task 7 | 200 `{"orders":{}}` both |

## Findings

### F1 — The HS256 pin has no regression test (`src/middleware/auth.ts:35-38`)

The diff calls the alg-confusion defence its main property. The property rests on one option
value, `algorithms: ["HS256"]`. No test would fail if that line were removed or widened.
`jose` still rejects `alg=none` without the option, so the loss is partial and silent.

Probes show the option works. Add two cheap tests to `tests/auth.test.ts`:
an unsigned `alg=none` token, and an `HS512` token signed with the correct secret.
Both must return 401. Suggested recheck: task 7 or the next auth touch.

### F2 — A whitespace-only `merchantId` is accepted (`src/middleware/auth.ts:41-48`)

`merchantId.length === 0` rejects `""` but accepts `" "`, `"  m-1"` and `"m-1 "`.
Probe: `{"merchantId":" "}` returns 200 and `req.auth.merchantId = " "`.

Impact today is low. No cross-tenant read happens, because task 6 binds the value as a parameter
and the scope simply matches no row. The failure is silent: the route returns an empty list
instead of 401. A padded id from `npm run token -- --merchant " m-1"` gives the same symptom.
`src/scripts/mint-token.ts:14-20` has the same acceptance rule.

Fix: trim once, then check length, in both places. One test with `" "` and one with `"m-1 "`.

### F3 — Token acceptance is unbound: no `iss`/`aud`, no maximum lifetime (`src/middleware/auth.ts:36-38`)

Any HS256 token signed with `JWT_SECRET` is accepted, whatever it was minted for.
The verifier passes no `issuer` and no `audience`, and it accepts any `exp` in the future:
a token with `exp` 10000 days out returns 200.

Both points are harmless while one token class exists. Part 2 adds a subscriber-scoped flow
(D001), and then a token minted for one caller class is valid for the other.
A long-lived bearer token also cannot be revoked: `jose` offers no `jti` check here.

Fix, cheapest first: set `issuer` and `audience` in the minter and require them in the verifier
(`src/scripts/mint-token.ts:31-33`, `src/middleware/auth.ts:36-38`); reject an `exp` further out
than the expected maximum. Decide this before Part 2 starts, not after.

### F4 — Task 7 makes the compose stack forgeable by anyone holding the repo (extends code-reviewer O1)

`docker-compose.yml` passes `JWT_SECRET: change-me-dev-only` to the api service.
That value is committed and public. Today the live route ignores auth, so the point is inert.
After task 7 mounts `requireAuth`, every token minted with that published value is valid
against any instance started with `docker compose up`.

Exposure is limited: the api binds `127.0.0.1:3000` only. The risk is real when someone exposes
the stack or copies the compose file to a shared host. This audit confirms code-reviewer O1
(the guard checks presence, not strength) with the same root cause; it is not a new finding.
Action for task 8: README says the placeholder must be replaced outside a loopback dev run,
and `mint-token` refuses to run when `NODE_ENV=production`. No code change is required now.

## Verdict

**DEGRADE** — all six required checks pass or are explicitly notApplicable. Forged, tampered,
expired, eternal, wrongly typed and alg-confused tokens all return one identical generic 401.
The scope comes only from verified claims. Findings F1–F4 are optional and recorded; none is a
blocker. F3 is the one to settle before Part 2 adds a second token class.

Decision-log rows checked: D001, D002, D003, D004, D005, D006, D007, D008, D009, D010, D011,
D012, D013, D014.