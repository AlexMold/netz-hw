# Tasks — part-1-orders-fix

## Tasks

### 1. Snapshot: original buggy orders.ts as the first commit — risk: normal, size: XS
- [x] Create `src/routes/orders.ts` exactly as the provided snippet; commit it alone as the repo's first commit (nothing else staged).
Acceptance: `git show --stat HEAD` lists only `src/routes/orders.ts` · code matches the provided snippet verbatim; intentional deviation (review F1/F2): the snippet's trailing two-line context comment (auth shape + orders columns) is omitted as brief prose, not code · no other files in the commit · Verify: `git log --oneline && git show --stat HEAD` · Depends: none · Files: `src/routes/orders.ts`
Review 2026-12-02: DEGRADE — F1/F2 record-only, wording amended above; commit d78eb51 unchanged. Report: `reviews/task-1-adversarial.md`.

### 2. Tooling scaffold + db pool — risk: normal, size: M
- [x] Add `package.json` (npm scripts: dev/build/typecheck/lint/test), strict `tsconfig.json`, Biome via script defaults, `.env.example` (DATABASE_URL, JWT_SECRET placeholders), `.gitignore` additions (coverage, tsbuildinfo), and `src/db.ts` (pg pool from env). Stage the already-written `AGENTS.md`, `CONTEXT.md` (glossary), and plan artifacts (`changes/`, `docs/decision-log.md`, review report) in this commit.
Acceptance: `npm install` succeeds · typecheck + lint + test gates green (vitest `--passWithNoTests` until task 5) · no real secrets anywhere, placeholders only · Verify: `npm install && npm run typecheck && npm run lint && npm test` · Depends: 1 · Files: `package.json`, `package-lock.json`, `tsconfig.json`, `.env.example`, `.gitignore`, `src/db.ts`, `tests/.gitkeep`
Review 2026-12-02: DEGRADE — F1–F7 record-only (`reviews/task-2-adversarial.md`). Carries: F1 db.ts comment wording + package.json formatting → task 4 commit; F2 test env bootstrap + unset-DATABASE_URL test → task 5; F4 single tsconfig kept (dist gitignored, never shipped — rationale recorded); F5 `npm ci` in README → task 8; F6 express is brief-mandated, D005 covers choice libraries only.

### 3. Local Postgres + server skeleton — risk: normal, size: M
- [x] Add `docker-compose.yml` (postgres:16 service, healthcheck, init mount), `db/init.sql` (orders table with the provided columns + seed rows for two merchants, documented assumption), `src/app.ts` (express app factory + orders router mounted at /v1), `src/server.ts` (listen).
Acceptance: `docker compose up -d` creates and seeds the orders table · `npm run dev` serves and `GET /v1/orders?status=paid` returns HTTP 200 (buggy payload expected until task 7) · gates green · Verify: `npm run typecheck && npm run lint && npm test && npm run build` + manual curl · Depends: 2 · Files: `docker-compose.yml`, `db/init.sql`, `src/app.ts`, `src/server.ts`
Review 2026-12-02: BLOCK C4 → remediated (Fix C4 cycle 1, Fix T1 cycle 2); final recheck DEGRADE, all required rows green. Reports: `reviews/task-3-adversarial.md`, `reviews/task-3-fix-c4-cycle1.md`, `reviews/task-3-fix-t1-cycle2.md`.

### Fix C4 (cycle 1) — task 3 review blocker — risk: normal, size: M
- [x] Add fail-closed JSON error middleware to `src/app.ts` (body-parse failure → 400 generic, anything else → 500 generic; replaces Express's default HTML/stack handler). Regression guard: `tests/app.test.ts` (malformed POST → 400 JSON, no internals) + env bootstrap (`vitest.config.ts`, `tests/setup.ts` — pulled forward from task 5, required by the guard). Cheap optional hardening from the same review: PORT validation (F3), db port bound to 127.0.0.1 (F5), init.sql empty-volume note (F7), proposal annotation numbering refresh (F2).
Acceptance: malformed POST returns 400 `{"error":"invalid JSON body"}` with no stack/paths · guard test fails without the handler · gates green · Verify: `npm test` + gates + curl POST · Depends: 3 · Files: `src/app.ts`, `src/server.ts`, `docker-compose.yml`, `vitest.config.ts`, `tests/setup.ts`, `tests/app.test.ts`, `changes/part-1-orders-fix/proposal.md`
Recheck cycle 1: original C4 verified fixed, guard non-vacuous; NEW BLOCK T1 — build emits dist/tests, vitest collects it, npm test fails after any build. Report: `reviews/task-3-fix-c4-cycle1.md`. (Task-2 F4 "harmless" rationale superseded by this evidence.)

### Fix T1 (cycle 2) — recheck blocker — risk: normal, size: S
- [x] Scope vitest collection to `tests/**/*.test.ts` and rename config to `vitest.config.mts` (ESM, kills the CJS Vite warning). Optional hardening from the same recheck: error handler stops logging request bodies (log only on 500), body-parser 413/415 map to their own statuses instead of 500; add a 413 guard test. 500-branch test deferred to task 7 (route failure tests) — recorded, not silent.
Acceptance: `npm run build` THEN `npm test` green (order matters — the cycle-1 failure mode) · malformed POST → 400, oversized → 413, both generic JSON · gates green · Verify: `npm run build && npm test && npm run typecheck && npm run lint` · Depends: Fix C4 · Files: `vitest.config.mts` (replaces `vitest.config.ts`), `src/app.ts`, `tests/app.test.ts`
Recheck cycle 2: DEGRADE — T1 lifted, guards proven non-vacuous, live 400/413/415 contract verified. Optional carries: O1 415 guard test → task 5; O2 drop `--passWithNoTests` → task 5; O3 `res.headersSent` guard in error handler → task 7; O4 biome lint glob covers config files → task 5.

### 4. Containerize: one-command isolated startup (D014) — risk: normal, size: M
- [x] Add multi-stage `Dockerfile` (node:22-alpine, npm ci, build, run dist/src/server.js) and `.dockerignore`; extend `docker-compose.yml` with the api service (depends_on db healthy, port 3000, dev-placeholder env). Carry-overs: format `package.json` (npm left it single-line) and fix `src/db.ts` comment wording (review F1: "must go through", not "goes through").
Acceptance: from a clean checkout `docker compose up --build` starts db + api with no host node/npm · `GET localhost:3000/v1/orders?status=paid` returns 200 (buggy payload expected until task 7; seed verified via psql) · gates green · Verify: `docker compose up --build -d` + curl + gates · Depends: 3 · Files: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `package.json` (format), `src/db.ts` (comment)
Review 2026-12-02: DEGRADE — all required rows green, live-verified (`reviews/task-4-adversarial.md`). Optional F1–F3 addressed in the hardening follow-up (USER node, api healthcheck + restart policy, *.md out of build context; re-verified: healthy, whoami=node, 200). F4 recorded: per-task human approval lives at the checkpoints (D002), plan approved via plannotator pn-6801be. F5 floating node:22-alpine tag accepted for the assessment (lockfile pins deps; digest pinning is a production hardening step).

### Checkpoint after tasks 1–4
- [x] gates green · first commit is the untouched snippet · one-command startup works end-to-end · human review before continuing — approved by the user in conversation 2026-12-02 ("давай" after the checkpoint summary)

### 5. JWT auth middleware (subscriber-scoped, extensible) — risk: high, size: M
- [x] Add `src/middleware/auth.ts` (jose HS256 verify of `Authorization: Bearer`; required `merchantId` claim; optional `subscriberId`; sets `req.auth`; 401 on any failure), dev-only `src/scripts/mint-token.ts`, and unit tests. Env bootstrap already landed in Fix C4; cover the unset-DATABASE_URL branch here (review F2 carry). Review carries: drop `--passWithNoTests` from the test script (O2), extend biome lint glob to config files (O4), add a 415 guard test (O1).
Acceptance: valid token → `req.auth = { merchantId, subscriberId? }` · missing header / bad signature / expired / missing merchantId claim → 401 (each covered by a test) · gates green · Verify: `npm test -- auth && npm run typecheck && npm run lint` · Depends: 4 · Files: `src/middleware/auth.ts`, `src/scripts/mint-token.ts`, `tests/auth.test.ts`
Review 2026-12-02 (4 personas): webperf PASS, code-reviewer DEGRADE, security-auditor DEGRADE, test-engineer BLOCK (F1 handler-never-runs untested, F2 HS256 pin untested, F3 generic body asserted on 1/3 branches — all mutation-proven). Reports: `reviews/task-5-*.md`. Remediation: Fix T2 (cycle 1) below.

### Fix T2 (cycle 1) — task 5 review blocker — risk: normal, size: M
- [x] Close the three required test gaps: handler-never-runs spy on every rejection, HS512-with-same-secret → 401 (pins algorithms), generic 401 body asserted on every branch. Batched hardening from optional findings: trim merchantId/subscriberId (whitespace-only scope rejected), case-insensitive Bearer (RFC 7235), JWT_SECRET min 32 chars (auth + minter + placeholders updated), minter refuses NODE_ENV=production. New edge tests: empty/whitespace merchantId, string exp, non-string subscriberId dropped, lowercase bearer, short-secret guard.
Acceptance: the reviewer's mutation probes now fail (next() after 401; dropping the algorithms pin; leaky bodies) · gates green · Verify: `npm test && npm run typecheck && npm run lint && npm run build` · Depends: 5 · Files: `src/middleware/auth.ts`, `src/scripts/mint-token.ts`, `tests/auth.test.ts`, `tests/bootstrap.test.ts`, `tests/setup.ts`, `.env.example`, `docker-compose.yml`
Deferred (recorded, not silent): iss/aud + max token lifetime → decide before Part 2 (security F3); README dev-secret warning → task 8 (security F4); single secret resolver → production hardening (code O1). 500-branch deferral: initially recorded as "unreachable in the shipped tree" — that premise was FALSE (review R2: POST with Content-Encoding gzip + non-gzip body reaches the handler's 500 branch; the original F2 probe missed it). Corrected in Fix R2 (cycle 3): encoding.unsupported → 415, request.aborted → 400, typeless zlib failures → 400 via the middleware-4xx status fallback, with regression tests; after the mapping no reachable trigger was FOUND (~20 crafted inputs probed — stated as "no trigger found", not unreachability), indirect coverage stands (deleting the route catch still answers generic 500 via the handler).
Recheck cycle 1: test-engineer DEGRADE (all three blockers lifted, mutation-proven), security-auditor DEGRADE (60 probes, claims verified). Task 5 final: DEGRADE. Reports: `reviews/task-5-fix-t2-cycle1-*.md`. Nuance C11: the string-exp test pins jose's own rejection; our `typeof exp` guard is defense-in-depth pinned by the no-exp test. Open hardening for the Part 2 auth amendment: iss/aud + max lifetime (F3), merchantId format incl. zero-width chars (N1), secret entropy vs length (N2), NODE_ENV casing convention (N3), minter flag-value parsing (N4).

### 6. Scope-enforcing orders repository — risk: high, size: S
- [x] Add `src/repositories/orders.ts`: `listOrders(scope: { merchantId: string }, status)` — merchantId required by type plus a runtime guard; parameterized SQL only; unit tests with a mocked pool.
Acceptance: every query binds merchant_id as a parameter (test asserts SQL text + values) · calling without merchantId is a type error and the runtime guard throws · gates green · Verify: `npm test -- orders-repo && npm run typecheck && npm run lint` · Depends: 4 · Files: `src/repositories/orders.ts`, `tests/orders-repo.test.ts`
Review 2026-12-02 (4 personas): webperf PASS, code-reviewer DEGRADE, security-auditor DEGRADE (83 probes, real-Postgres isolation verified), test-engineer DEGRADE (all required mutations caught). Final: DEGRADE. Reports: `reviews/task-6-*.md`. Hardening batch applied per reviewer recommendations: Object.hasOwn guard (N1), exact-message + non-string + inherited-scope tests (O1/N2/F1), toHaveBeenCalledTimes(1) + all-calls SQL check (F2); gates re-run green, no fresh review pass (task 7 covers the served end-state). Carries: zero-width ids (N3) → Part 2 auth amendment; no LIMIT/ORDER BY (webperf O2) → Part 2/Q3 decision; index-shape argument for Q3 recorded (shape, not EXPLAIN).

### 7. Fixed GET /v1/orders route — risk: high, size: M
- [x] Rewrite `src/routes/orders.ts`: auth middleware → zod-validated status (required, allowlist) → repository → row-shape validation → 200 `{ orders }`; try/catch → generic 500. Add `src/validation.ts` (status enum + row schema) and supertest tests. Include a code comment that reads bypassing the service layer is a first-implementation simplification (D011). Review carry O3: add `res.headersSent` guard to the app error handler. Perf carry (webperf O5): one warm-token p95 probe after auth is mounted, record numbers for PERF.md.
Acceptance: tests prove all four defect classes fixed (injection/invalid input → 400; tenant isolation; DB rejection → 500 without internals; malformed row → 500) · no string interpolation into SQL anywhere · gates green · Verify: `npm test && npm run typecheck && npm run lint && npm run build` · Depends: 5, 6 · Files: `src/routes/orders.ts`, `src/validation.ts`, `tests/orders-route.test.ts`
Evidence 2026-12-02: 14 route tests (46 total green). Live smoke on the containerized app + real Postgres: m-1 token → only o-1, m-2 token → only o-3, injection → 400, no auth → 401. Warm-token probe (webperf O5 carry): tool = in-process fetch loop via tsx (host Node 26 → Docker node:22-alpine api), window ≈ 11:16Z, n=200 sequential requests, p50 0.84ms, p95 1.36ms, max 30.91ms (single scheduling outlier, not reproduced by reviewers); loopback, 3-row seed, single client; an indication and the baseline itself, not a load test. Numbers carried to PERF.md.
Review 2026-12-02 (in progress): webperf PASS (independent probe same magnitude; cross-persona F1 healthcheck regression), code-reviewer BLOCK C8 (F1: auth mounted on the probed route → api unhealthy; optional O1 validation.ts outside D012 enumeration, O2 route catch lacks headersSent guard, O3 three 400 tests lack no-query assertion). Remediation: Fix C8 (cycle 1) below.

### Fix C8 (cycle 1) — task 7 review blocker — risk: normal, size: S
- [x] Add auth-free `GET /healthz` liveness endpoint in src/app.ts (no data, no DB; delta: specs/health/spec.md, D016) and point the compose healthcheck at it. Batched optional fixes: route catch headersSent guard (O2), no-query assertions on empty/array/unknown 400 tests (O3), D015 amends D012 folder enumeration (O1), probe tool+window recorded in Evidence (webperf precision gap). Healthz guard test added.
Acceptance: `docker compose up --build` → api healthy again · /healthz 200 without token, /v1/orders still 401 without token · gates green · Verify: docker compose ps + curl + gates · Depends: 7 · Files: `src/app.ts`, `docker-compose.yml`, `src/routes/orders.ts`, `tests/app.test.ts`, `tests/orders-route.test.ts`, `changes/part-1-orders-fix/specs/health/spec.md`, `docs/decision-log.md`

### Fix T6 (cycle 2) — task 7 test-engineer blocker + security optional — risk: normal, size: S
- [x] Add the float-row test (`total_cents: 12.5` → 500, pins the integer clause, test F1). Record the error-handler 500-branch rationale (test F2, closes the Fix T1 deferral). Pin server-side logging with console.error spies on both failure paths (test F3). Sanitize the route catch log to message-only — never the whole driver error object (security F1, Part 2 write-path carry). Record headersSent guard as untested-by-design: no reachable trigger, handler not exported (test F4).
Acceptance: deleting `.int()` from validation now fails a test · removing either failure-path log now fails a test · gates green · Verify: `npm test && npm run typecheck && npm run lint && npm run build` · Depends: Fix C8 · Files: `src/routes/orders.ts`, `tests/orders-route.test.ts`, `changes/part-1-orders-fix/tasks.md`
Recheck cycle 2: code-reviewer PASS (C8 closed, live healthy). test-engineer BLOCK R2 — the 500-branch "unreachable" record rests on a false premise (gzip content-encoding path reaches it). Remediation: Fix R2 (cycle 3) below.

### Fix R2 (cycle 3) — recheck blocker: false unreachability premise — risk: normal, size: S
- [x] Map body-parser client errors correctly (review R2, probe-verified shapes): `encoding.unsupported` → 415, `request.aborted` → 400, and typeless decompression failures (status 400, no type) via a middleware-4xx status fallback; add gzip-bad-body (400) and unknown-encoding (415) regression tests; sanitize the app handler's 500 log to message-only; pin the route log's message-only shape via toHaveBeenCalledWith; restate the tasks.md closure truthfully (premise was false, corrected, mapping + tests landed).
Acceptance: gzip bad-body POST → 400 generic, unknown encoding → 415 (tests fail without the mapping/fallback) · reverting the ROUTE log to whole-object fails a test (app-handler log sanitization is unpinned — its 500 branch has no found trigger; recorded, not claimed) · gates green · Verify: `npm test && gates` + live curl · Depends: Fix T6 · Files: `src/app.ts`, `tests/app.test.ts`, `tests/orders-route.test.ts`, `changes/part-1-orders-fix/tasks.md`
Note: cycle 3/3 — if the recheck blocks again, stop and hand to the user per the remediation rule.
Recheck cycle 3: DEGRADE — R2 closed, all mutations verified (fallback removal, log revert, .int() removal each fail a test), 50/50 gates. Task 7 final: DEGRADE (webperf PASS, code-reviewer PASS recheck, security DEGRADE, test-engineer DEGRADE recheck). Reports: `reviews/task-7-*.md`. Record carries to task 8: app-handler log sanitization unpinned; request.aborted map entry is cosmetic (the 4xx fallback already answers 400) and unpinned.

### Checkpoint after tasks 5–7
- [x] gates green · end-to-end against Docker Postgres: minted token → scoped orders; injected status → 400 · human review before continuing — approved by the user in conversation 2026-12-02 ("yes" after the checkpoint summary)

### 8. BUGS.md + README run section — risk: normal, size: S
- [x] Write `BUGS.md` (per defect: what it was / what it caused / the fix — including unvalidated input types, unhandled query rejection, and unvalidated DB output) and `README.md` (run commands: `docker compose up --build` as the one-command path, `npm ci` for reproducibility, `cp .env.example .env` for the local dev path; documented assumptions: status enum, init.sql, auth model; Key Decisions section started). Security carry (task-5 F4): warn that compose/.env.example JWT_SECRET is a dev placeholder and must be replaced in any real deployment; note that a stale local .env with a <32-char secret now fails fast at import (re-copy from .env.example).
Acceptance: every fixed defect class documented with cause and fix · run commands work from a clean clone · English only, no brief text or private paths · Verify: manual review + clean-clone smoke · Depends: 7 · Files: `BUGS.md`, `README.md`
Review 2026-12-02: BLOCK C2-6 — BUGS.md claimed all four malformed-row tests assert no-leak; the empty-id test asserts status only. Optional wording: premature "every task reviewed", ADRs listed before existence, scripts/ omitted, parse-cost attribution, concurrency-simulation claim, superseded D012 citation. Remediation: Fix C2 (cycle 1) below.

### Fix C2 (cycle 1) — task 8 review blocker — risk: normal, size: S
- [x] Doc-side corrections only: BUGS.md no-leak claim narrowed to the three tests that assert it; README Status reworded (gate-before-done process statement), layout adds scripts/ and marks ADRs as landing at converge, parse-cost tradeoff cites whole-request numbers honestly, concurrency simulation stated as planned-not-performed, D012 citation replaced with D015.
Acceptance: every doc claim matches the tree and the recorded evidence · gates stay green · Verify: one-row C2-6 recheck + gates · Depends: 8 · Files: `BUGS.md`, `README.md`
Recheck cycle 1: PASS — C2-6 and all wording rows verified against the tree; gates 50/50. Task 8 final: PASS after remediation. Reports: `reviews/task-8-adversarial.md`, `reviews/task-8-fix-c2-recheck.md`. All Part 1 tasks [x]; proceeding to Phase 7 converge (ship fan-out, spec merge, archive).

### Fix C4 (ship cycle 1) — ship-gate blocker: idle pool error kills the process — risk: normal, size: S
- [ ] Add `pool.on("error")` listener in src/db.ts (message-only log, keep serving) + regression test emitting the event (tests/db.test.ts). Batched record fixes from the ship code review: README log-hygiene claim narrowed (O1) + pool-max ceiling documented (webperf note); D017 extends the error contract (O2); checkpoint approvals recorded (O3, user-approved in conversation); tenant-auth delta amended to describe shipped auth: exp required, secret ≥32, trimmed ids, case-insensitive Bearer (O4).
Acceptance: emitting a pool 'error' event logs and does not throw (test fails without the listener) · delta matches shipped behavior · gates green · Verify: `npm test && gates` · Depends: 8 · Files: `src/db.ts`, `tests/db.test.ts`, `README.md`, `docs/decision-log.md`, `changes/part-1-orders-fix/tasks.md`, `changes/part-1-orders-fix/specs/tenant-auth/spec.md`

## Testing Strategy

- Unit (Vitest, mocked `pg` pool): auth rejection paths, repository parameter
  binding + scoping guard, route validation / isolation / failure paths.
- HTTP-level (supertest against `src/app.ts`): 400/401/500/200 contracts.
- Edge cases: empty/array/object/unknown status, SQL-injection payload,
  expired and tampered tokens, cross-tenant rows, pool rejection, malformed
  DB row (wrong types, unknown status), unset DATABASE_URL.
- Determinism: no network/clock dependence — tokens signed with relative
  expiry, pool fully mocked; tests/setup.ts provides env bootstrap.
- Tasks 1–4 carry no unit tests by design: git evidence (1), gates (2),
  docker + curl smoke (3, 4). Real-DB integration tests arrive with Part 2
  migrations; checkpoints include a manual end-to-end against Docker.
- Task 8 (docs): reviewed against the diff + clean-clone smoke.

## Discovered Tasks

(empty until execution finds work the change did not cover)
