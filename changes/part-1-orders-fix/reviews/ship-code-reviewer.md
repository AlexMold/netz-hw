# Phase 7 — ship code review of the complete change `part-1-orders-fix`

reviewed: `d78eb51..39b50d0` (final tree, 19 commits) |
reviewedBy: code-reviewer (ship, 1 fresh context) |
decisionLog: D001–D016 checked (D012 marked superseded by D015); load-bearing
D003, D004, D007, D014, D015, D016 |
window: 2026-12-02 11:49Z–12:35Z |
recheckCondition: re-run C4 and C5 after any change to `src/db.ts` or `README.md`;
re-run C1–C8 in full after any change to `src/`, `tests/`, `package.json`,
`tsconfig.json`, `docker-compose.yml`, `Dockerfile`, `db/init.sql`, the three delta
specs or `docs/decision-log.md`.

## Method

Read before judging: `changes/part-1-orders-fix/proposal.md`, `tasks.md` (all eight
tasks, `Fix C4`, `Fix T1`, `Fix T2`, `Fix C8`, `Fix T6`, `Fix R2`, both checkpoints,
Testing Strategy, Discovered Tasks), the three delta specs (`tenant-auth`,
`orders-api`, `health`), `docs/decision-log.md` (D001–D016), `BUGS.md`, `README.md`,
`CONTEXT.md`, and the per-task reports in `reviews/` for the state of closed findings.
Then the final tree itself: all eight files under `src/`, all six under `tests/`,
`package.json`, `tsconfig.json`, `vitest.config.mts`, `Dockerfile`, `.dockerignore`,
`docker-compose.yml`, `.env.example`, `db/init.sql`, `.gitignore`, `git ls-files`.

Ran: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, then `npm test`
again after the build (the cycle-2 T1 failure mode); `git show --stat d78eb51`;
`git diff d78eb51..HEAD`; `git ls-files`; greps for `any`/casts, local paths and
usernames, `D012` citations, `TODO`/`FIXME`, and `pool.on`.

Live probes against the already-running compose stack, read-only: `/healthz`, `/healthz`
again after every other probe, `GET /v1/orders` with no token, with an m-1 token, with an
m-2 token, with an m-1 token plus a client-supplied `merchantId=m-2`, `status` variants
(`paid`, `pending`, `Paid`, `%20paid`, `paid%27`, repeated key, `status[paid]=1`,
`status[]=paid`), a bad JSON body, a gzip-encoded non-gzip body, an unknown
`Content-Encoding`, an oversized body, an expired token, a wrong-secret token, a token
without `merchantId`, a lowercase `bearer` scheme, an empty Bearer value, a Basic scheme,
and an unknown route; plus `id`/`NODE_ENV`/`node -v` inside the api container, a grep of
`dist/src/app.js` for the R2 mapping, and `docker compose logs api`.

One failure-path reproduction outside the shared stack, because probing it live would
restart the api container: the repo's own `pg@8.23.1` + `pg-pool@3.14.0` and the same
`new Pool({ connectionString })` construction as `src/db.ts`, with the probe's own backend
terminated through `pg_terminate_backend`. Nothing was stopped, rebuilt or written; the
stack is `healthy` and was left as found (no `down`, no `--build`, no data written, no
container restarted). No file was edited except this report. No subagents.

Not run: a clean-clone `docker compose up --build` (would rebuild the shared image; the
running image answers every probe as the final tree does — `dist/src/app.js` carries the
R2 mapping, `/healthz` is live, `USER node`, `NODE_ENV=production`); mutation probes
(the tree must stay untouched for this gate); a load or concurrency run (out of scope,
and the recorded p50/p95 probe is already labelled as an indication, not a load test).

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| C1 | Final-tree scope | every tracked file belongs to a task or fix `Files:` entry | required | evaluated | PASS — `git ls-files` maps one-to-one onto the declared sets: snapshot `src/routes/orders.ts` (task 1); `package.json`, `package-lock.json`, `tsconfig.json`, `.env.example`, `.gitignore`, `src/db.ts`, `AGENTS.md`, `CONTEXT.md`, `changes/**`, `docs/decision-log.md` (task 2); `docker-compose.yml`, `db/init.sql`, `src/app.ts`, `src/server.ts` (task 3); `Dockerfile`, `.dockerignore` (task 4); `src/middleware/auth.ts`, `src/scripts/mint-token.ts`, `tests/auth.test.ts` (task 5); `src/repositories/orders.ts`, `tests/orders-repo.test.ts` (task 6); `src/validation.ts`, `src/routes/orders.ts`, `tests/orders-route.test.ts` (task 7); `BUGS.md`, `README.md` (task 8); `tests/setup.ts`, `tests/app.test.ts`, `vitest.config.mts`, `changes/.../specs/health/spec.md` (Fix C4/T1/C8). No file outside the change, no generated output, working tree clean |
| C2-1 | Task evidence — 1–4 | each task's acceptance is visible in the tree | required | evaluated | PASS — task 1: `git show --stat d78eb51` lists `src/routes/orders.ts` alone (16 lines, the buggy handler: `as string`, unawaited `pool.query`, concatenated SQL). Task 2: scripts `dev/build/typecheck/lint/test`, strict `tsconfig.json`, `src/db.ts` throwing on unset `DATABASE_URL`. Task 3: compose db with healthcheck + init mount, seeded `db/init.sql`, app factory + listener. Task 4: multi-stage `Dockerfile`, `.dockerignore`, api service; verified live: image runs as `uid=1000(node)`, `NODE_ENV=production`, node v22.23.5, `dist/src/server.js` serving |
| C2-2 | Task evidence — 5–8 | each task's acceptance is visible in the tree | required | evaluated | PASS — task 5: `src/middleware/auth.ts` (HS256 pinned, merchantId required, subscriberId optional, 401 generic) + `src/scripts/mint-token.ts` + 18 auth tests; task 6: `src/repositories/orders.ts` (type + own-property runtime guard, static parameterized SQL) + 8 repo tests; task 7: route rewritten, `src/validation.ts` boundary schemas, 14 route tests, 6 app tests; task 8: `BUGS.md` six defect write-ups, `README.md` run paths and five Key Decisions |
| C2-3 | Fix-entry evidence | every fix entry landed with its named evidence | required | evaluated | PASS — `Fix C4`: fail-closed error middleware + 400 guard; `Fix T1`: `vitest.config.mts` collects `tests/**/*.test.ts` only, 413/415 mapping + 413 test (build-then-test re-run green); `Fix T2`: handler-never-runs spy on every rejection (`tests/auth.test.ts:46`), HS512-with-same-secret 401 (`:111`), generic body on every branch (`:45`), trim + lowercase bearer + 32-char secret + minter prod refusal; `Fix C8`: `/healthz` + guard test (`tests/app.test.ts:9`), compose healthcheck on `/healthz`, `res.headersSent` guard in the route catch, no-query assertions on the empty/array/unknown 400 tests, D015 + D016 rows, probe tool and window in the task-7 Evidence; `Fix T6`: float-row test (`tests/orders-route.test.ts:173`), console spies on both failure paths (`:134`, `:150`), message-only route log, headersSent untested-by-design recorded; `Fix R2`: `encoding.unsupported` → 415, `request.aborted` → 400, middleware-4xx status fallback (`src/app.ts:24-29`), gzip-bad-body and unknown-encoding tests (`tests/app.test.ts:46`, `:57`), app-handler log sanitized, tasks.md restated honestly |
| C2-4 | Delta `tenant-auth` behavior | each requirement and scenario holds in the final tree | required | evaluated | PASS — valid token → `req.auth` (`tests/auth.test.ts:50`, live 200 with m-1 scope); missing header / non-Bearer / garbage / wrong secret / expired / missing merchantId / non-string / empty / whitespace id / no exp → 401 with handler never running (`tests/auth.test.ts:87-146`; live: empty Bearer, Basic, expired, wrong secret, no `merchantId` claim all 401); client-supplied `merchantId` ignored (`tests/orders-route.test.ts:53`, live `&merchantId=m-2` still returns `o-1`) |
| C2-5 | Delta `orders-api` behavior | each requirement and scenario holds in the final tree | required | evaluated | PASS — scoped listing (`WHERE merchant_id = $1 AND status = $2`, live m-1 → `o-1`, m-2 → `o-3`, m-1 `pending` → `o-2`); injection rejected before SQL (route test + live 400 `invalid status parameter`); input validation on missing/empty/repeated/object/unknown/uppercase/space-padded (route tests + live 400 for `Paid`, `%20paid`, `status[paid]=1`, `status[]=paid`, `paid'`); scoped repository (type error asserted by `@ts-expect-error`, runtime guard throws, no scope-less path); failure handling (repo rejection → generic 500, no internals, message-only log); row validation (wrong type, float, unknown status, empty id → 500, no data); empty result → 200 `{orders: []}` |
| C2-6 | Delta `health` behavior | each requirement and scenario holds in the final tree | required | evaluated | PASS — `/healthz` → 200 `{"status":"ok"}` with no token, no DB round-trip (`tests/app.test.ts:9`, live before and after all probes); `/v1/orders` without a token still 401, so the health endpoint changed no auth behavior |
| C3 | Type escapes at trust boundaries | no `any`/casts at a boundary in `src/` | required | evaluated | PASS — grep for `any`, `as <Type>`, `as unknown`, `@ts-ignore`, `@ts-expect-error` in `src/` returns nothing. Query: `statusQuerySchema.safeParse(req.query)`. Token claims: `typeof payload.merchantId === "string"`, `typeof exp === "number"`. Rows: repository returns `Promise<unknown[]>`, route parses with `orderRowsSchema`. Env: `if (!connectionString)`, `if (!secret || secret.length < 32)`, PORT range check. The only `any`-typed value is Express's `ErrorRequestHandler` error parameter, read without a cast and narrowed with `typeof err?.status === "number"` |
| C4 | Failure paths handled or rethrown with a comment | route catch, app handler, repo guard, auth, env guards | required | **evaluated — failed** | FAIL — all five enumerated paths are handled as the change describes (route catch → generic 500 message-only, app handler fail-closed with headersSent delegation, repo guard throws before any query, auth 401s on every branch, env guards fail fast), but one failure path in `src/` is unhandled and kills the process: the shared pool has no `error` listener. See F1 |
| C5 | Committed junk and doc/tree agreement | no artifacts; every doc claim is backed by the tree | required | evaluated | PASS — no `node_modules`, `dist`, `coverage`, `.env`, secret, local path or username in `git ls-files`; `.gitignore` covers all of them; `.env.example` and compose carry literal placeholders labelled as such. Claims re-verified: "50 tests" (50/50), the API contract table (400/401/413/415/500 all reproduced live), the seed rows and tenant matrix, `npm ci` from the lockfile, `/healthz` liveness, non-root prod-deps image, D015 citation, no ADR asserted, `src/scripts/` in the layout, whole-request p50/p95 attributed honestly, concurrency simulation stated as not performed, the BUGS 6 no-leak claim narrowed to the three tests that assert it. One wording overreach: see O1 |
| C6 | Duplication / oversized functions | no copy-paste >30 lines, no function >200 lines without reason | optional | evaluated | PASS — largest function is the 34-line route handler; the app error handler is 34 lines; the only duplicated literal is the scoped SQL string in `tests/orders-repo.test.ts`, which is the declared acceptance line ("test asserts SQL text") |
| C7 | Naming | names do not lie | optional | evaluated | PASS — `requireAuth` guards and 401s, `getAuth` throws when the middleware is not mounted, `listOrders` takes a required scope, `statusQuerySchema`/`orderRowsSchema` name their boundary, `mapped`/`known` describe the body-parser map. Two record-only nits in O3 and O4 |
| C8 | Decision-log consistency | nothing contradicts an active row; superseded rows respected | required | evaluated | PASS — D001 (HS256, required `merchantId`, optional `subscriberId`, scope from claims only), D003 (type + own-property runtime guard, no scope-less path), D004 (both boundaries validated, fail closed, no cast), D005 (jose/zod/pg/Biome/Vitest+supertest/tsx exactly as installed), D006 (`db/init.sql` labelled a stand-in), D007 (allowlist, 400/500 contract, details server-side only), D011 (the mandated CQRS-lite comment is at `src/routes/orders.ts:9-10`), D014 (one command, db + api, multi-stage, non-root), D015 (validation.ts enumerated; the inward dependency rule holds — no express or pg import in `src/repositories/` or `src/validation.ts`), D016 (`/healthz` auth-free, no DB, never probed by the healthcheck as a data route). D012 is marked superseded and no active document cites it as authority; D008–D010, D013 describe Part 2 work and are not contradicted. One amendment gap: see O2 |
| S | Secrets and privacy | no real secret, no private path, no brief text | required | evaluated | PASS — `JWT_SECRET` (37 chars) and `POSTGRES_PASSWORD` are documented dev placeholders, minter refuses `NODE_ENV=production`; grep for local paths, usernames and home-directory references across all tracked files returns nothing; the committed prose is English and quotes only this repo's own code |

## Findings

### F1 — required, C4: the shared pool has no `error` listener, so an idle-connection failure kills the api process

`src/db.ts:10` exports `new Pool({ connectionString })` and nothing in `src/` subscribes
to the pool's `error` event (grep for `pool.on` in `src/`: none).

`pg-pool@3.14.0` documents and implements the path: an idle client carries an
`idleListener` (`node_modules/pg-pool/index.js:52-62`) that re-emits the client error on
the pool (`pool.emit("error", err, client)`). An EventEmitter `error` with no listener
throws, so the process exits instead of answering the request.

Reproduced with the repo's own dependency tree and the same construction as `src/db.ts`:
connect, release the client back to the idle set, terminate that backend through
`pg_terminate_backend` from a second connection. Result: `Unhandled 'error' event`,
`error: terminating connection due to administrator command` (SQLSTATE 57P01), exit
code 1, driver stack trace on the way out. This was not run against the shared stack
because it would restart the api container; the mechanism does not depend on the app's
other code.

Why this matters for the change, not just in general:

- The `orders-api` delta requires that "any database failure SHALL produce a generic 500
  JSON body with no SQL, stack trace, or driver internals". Query failures honour that
  (verified). A connection lost while the client sits idle does not: it produces a dead
  process and a stack trace in the container log.
- Event-scoped, not hypothetical: `docker compose restart db`, a Postgres restart after
  a configuration change, a laptop sleep/resume against a loopback port, or any
  `pg_terminate_backend`. `restart: unless-stopped` brings the api back, so the blast
  radius is one failed request plus a stack trace, not a lost request or data — which is
  why this is one finding and not a redesign.

Smallest complete fix: subscribe once in `src/db.ts`, log the message only (consistent
with the S4 rule already applied in the route and the app handler), and add a
`shortcut:`-style comment stating that a lost idle connection is dropped from the pool
and the next query reconnects. A test is optional here: the path is an event, not a
call, and pinning it needs a fake emitter rather than a mocked `query`. If you want the
behaviour pinned, a unit test on a locally constructed `Pool` with a stub client emitter
is the cheap shape; otherwise record the choice as "untested by design, verified by
probe" the way the headersSent guard already is.

### O1 — optional, C5: the README log claim is broader than the pinned behaviour

`README.md` states that "No stack traces, SQL, or row values ever reach the client or the
logs." The client half is demonstrated. The log half is narrower in the tree than in the
sentence, twice over:

- the unhandled pool error of F1 writes a driver stack trace to the container log;
- the route and the app handler log `err.message`, and some `pg` error messages embed the
  SQL fragment that failed (a syntax-error message carries the offending token).

Reword to what is actually enforced — generic bodies to the client; on the server side
the driver message only, never row values, never the request — or pin the claim. This is
a wording fix, not a code change, unless F1 is fixed by ignoring the event silently,
which the same fix's log line would resolve.

### O2 — optional, C8: the shipped error contract has 413/415 but no decision row says so

D007 enumerates two classes: invalid input → 400, DB error or malformed row → 500. The
tree adds 413 (oversized body) and 415 (unsupported charset or content encoding) as
transport-level client errors, documented in `README.md` and tested in
`tests/app.test.ts`. This is not a contradiction — D007's clause is about the status
parameter and about not leaking internals, and both hold — and the earlier recheck
recorded the same reading. But the contract now lives only in prose and tests. When the
deltas are merged, either extend D007's wording or add a row, otherwise the next reader
learns the error contract from the README rather than from the decision log.

### O3 — optional, C7: two checkpoint lines are unticked in a change where every task is `[x]`

`changes/part-1-orders-fix/tasks.md:36` and `:76` (the checkpoints after tasks 1–4 and
5–7) are still `- [ ]`, while tasks 5–8 ran after them. Nothing in the tree claims those
human approvals happened — the unticked box is honest — but a reviewer of the package
will ask how the gate was skipped. Ticking them with a date, or leaving them and saying
in the change notes that approval came from the plan-level review, is a human decision,
not a code change. Record-only from this gate.

### O4 — optional, C2 (merge note): the shipped auth contract is stricter than the delta

The `tenant-auth` delta describes a signed, unexpired token with a `merchantId` claim. The
tree additionally requires a numeric `exp` (eternal tokens rejected), a secret of at least
32 characters, and trims `merchantId`/`subscriberId` before use. All three are tested.
If they are not written into the merged living spec, the spec will under-describe the
contract that the tests pin, and a future refactor can drop them without a spec change.

## Merge-readiness of the deltas

| Delta | Requirement | Shipped? | Note for converge |
|---|---|---|---|
| tenant-auth | JWT authentication middleware (HS256, required `merchantId`, optional `subscriberId`, `req.auth` from verified claims only) | yes | add the stricter clauses from O4 (`exp` required, 32-char secret, trimmed ids) |
| tenant-auth | Scenario: valid token → `req.auth` | yes | — |
| tenant-auth | Scenario: rejected token → 401, handler never runs | yes | — |
| tenant-auth | Trusted scope only (client ids ignored) | yes | — |
| orders-api | Tenant-scoped listing via parameterized query binding `merchant_id` from auth | yes | — |
| orders-api | Scenario: scoped result | yes | — |
| orders-api | Scenario: injection attempt → 400, never reaches SQL | yes | — |
| orders-api | Request input validation, allowlist, 400 and no query | yes | — |
| orders-api | Scoped repository layer (type + runtime guard, no scope-less path) | yes | — |
| orders-api | Failure handling, await + try/catch → generic 500 | yes, for query failures | F1 covers the connection-lifecycle path the requirement does not name; fix it or state the boundary in the merged spec |
| orders-api | Response row validation, malformed row → generic 500 | yes | — |
| orders-api | Scenario: empty result → 200 `{orders: []}` | yes | — |
| health | Liveness endpoint `/healthz`, 200 `{status:"ok"}`, no auth, no data, no DB | yes | — |
| health | Scenario: unauthenticated probe | yes | — |
| health | Scenario: data routes stay guarded (401) | yes | — |
| — | Error-contract surface (400/401/413/415/500) documented but not in any delta | yes | see O2 |

`specs/` does not exist in the tree yet, so each delta merges as a new capability file;
nothing has to be reconciled against an existing living spec.

## Decision-log rows checked

D001, D002, D003, D004, D005, D006, D007, D008, D009, D010, D011, D012 (superseded by
D015), D013, D014, D015, D016. Load-bearing for this gate: D003, D004, D007, D014, D015,
D016.

## Verdict

**BLOCK** — one required finding (F1), in `src/db.ts`. Every delta requirement is
satisfied by the final tree and verified live; the gates are green (typecheck, lint,
50/50 tests, build, build-then-test); no scope creep, no type escapes, no committed junk,
no decision-log contradiction. F1 is an unhandled failure path in a file the change owns,
it is reproducible with the repo's own dependencies, and the fix is a few lines in one
file. Three optional findings (O1 wording, O2 error-contract record, O3 checkpoints) and
one merge note (O4) are DEGRADE-only and can be taken in the same pass or at converge.

After the F1 fix: re-run the four gates, re-read C4 and C5, and this gate can move to
PASS; a full re-run of C1–C8 is needed only if any file outside `src/db.ts` changes.