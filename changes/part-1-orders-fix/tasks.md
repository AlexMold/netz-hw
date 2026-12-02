# Tasks — part-1-orders-fix

## Tasks

### 1. Snapshot: original buggy orders.ts as the first commit — risk: normal, size: XS
- [x] Create `src/routes/orders.ts` exactly as the provided snippet; commit it alone as the repo's first commit (nothing else staged).
Acceptance: `git show --stat HEAD` lists only `src/routes/orders.ts` · code matches the provided snippet verbatim; intentional deviation (review F1/F2): the snippet's trailing two-line context comment (auth shape + orders columns) is omitted as brief prose, not code · no other files in the commit · Verify: `git log --oneline && git show --stat HEAD` · Depends: none · Files: `src/routes/orders.ts`
Review 2026-12-02: DEGRADE — F1/F2 record-only, wording amended above; commit d78eb51 unchanged. Report: `reviews/task-1-adversarial.md`.

### 2. Tooling scaffold + db pool — risk: normal, size: M
- [ ] Add `package.json` (npm scripts: dev/build/typecheck/lint/test), strict `tsconfig.json`, Biome via script defaults, `.env.example` (DATABASE_URL, JWT_SECRET placeholders), `.gitignore` additions (coverage, tsbuildinfo), and `src/db.ts` (pg pool from env). Stage the already-written `AGENTS.md`, `CONTEXT.md` (glossary), and plan artifacts (`changes/`, `docs/decision-log.md`, review report) in this commit.
Acceptance: `npm install` succeeds · typecheck + lint + test gates green (vitest `--passWithNoTests` until task 4) · no real secrets anywhere, placeholders only · Verify: `npm install && npm run typecheck && npm run lint && npm test` · Depends: 1 · Files: `package.json`, `tsconfig.json`, `.env.example`, `.gitignore`, `src/db.ts`

### 3. Local Postgres + server skeleton — risk: normal, size: M
- [ ] Add `docker-compose.yml` (postgres:16), `db/init.sql` (orders table with the provided columns, documented assumption), `src/app.ts` (express + orders router mounted at /v1), `src/server.ts` (listen).
Acceptance: `docker compose up -d` creates the orders table · `npm run dev` serves and `GET /v1/orders?status=paid` returns HTTP 200 (buggy payload expected until task 6) · gates green · Verify: `npm run typecheck && npm run lint && npm test && npm run build` + manual curl · Depends: 2 · Files: `docker-compose.yml`, `db/init.sql`, `src/app.ts`, `src/server.ts`

### Checkpoint after tasks 1–3
- [ ] gates green · first commit is the untouched snippet · server + DB run locally · human review before continuing

### 4. JWT auth middleware (subscriber-scoped, extensible) — risk: high, size: M
- [ ] Add `src/middleware/auth.ts` (jose HS256 verify of `Authorization: Bearer`; required `merchantId` claim; optional `subscriberId`; sets `req.auth`; 401 on any failure), dev-only `src/scripts/mint-token.ts`, and unit tests.
Acceptance: valid token → `req.auth = { merchantId, subscriberId? }` · missing header / bad signature / expired / missing merchantId claim → 401 (each covered by a test) · gates green · Verify: `npm test -- auth && npm run typecheck && npm run lint` · Depends: 3 · Files: `src/middleware/auth.ts`, `src/scripts/mint-token.ts`, `tests/auth.test.ts`

### 5. Scope-enforcing orders repository — risk: high, size: S
- [ ] Add `src/repositories/orders.ts`: `listOrders(scope: { merchantId: string }, status)` — merchantId required by type plus a runtime guard; parameterized SQL only; unit tests with a mocked pool.
Acceptance: every query binds merchant_id as a parameter (test asserts SQL text + values) · calling without merchantId is a type error and the runtime guard throws · gates green · Verify: `npm test -- orders-repo && npm run typecheck && npm run lint` · Depends: 3 · Files: `src/repositories/orders.ts`, `tests/orders-repo.test.ts`

### 6. Fixed GET /v1/orders route — risk: high, size: M
- [ ] Rewrite `src/routes/orders.ts`: auth middleware → zod-validated status (required, allowlist) → repository → row-shape validation → 200 `{ orders }`; try/catch → generic 500. Add `src/validation.ts` (status enum + row schema) and supertest tests. Include a code comment that reads bypassing the service layer is a first-implementation simplification (D011).
Acceptance: tests prove all four defect classes fixed (injection/invalid input → 400; tenant isolation; DB rejection → 500 without internals; malformed row → 500) · no string interpolation into SQL anywhere · gates green · Verify: `npm test && npm run typecheck && npm run lint && npm run build` · Depends: 4, 5 · Files: `src/routes/orders.ts`, `src/validation.ts`, `tests/orders-route.test.ts`

### Checkpoint after tasks 4–6
- [ ] gates green · end-to-end against Docker Postgres: minted token → scoped orders; injected status → 400 · human review before continuing

### 7. BUGS.md + README run section — risk: normal, size: S
- [ ] Write `BUGS.md` (per defect: what it was / what it caused / the fix — including unvalidated input types, unhandled query rejection, and unvalidated DB output) and `README.md` (run commands, documented assumptions: status enum, init.sql, auth model; Key Decisions section started).
Acceptance: every fixed defect class documented with cause and fix · run commands work from a clean clone · English only, no brief text or private paths · Verify: manual review + `npm install && npm run dev` smoke · Depends: 6 · Files: `BUGS.md`, `README.md`

## Testing Strategy

- Unit (Vitest, mocked `pg` pool): auth rejection paths, repository parameter
  binding + scoping guard, route validation / isolation / failure paths.
- HTTP-level (supertest against `src/app.ts`): 400/401/500/200 contracts.
- Edge cases: empty/array/object/unknown status, SQL-injection payload,
  expired and tampered tokens, cross-tenant rows, pool rejection, malformed
  DB row (wrong types, unknown status).
- Determinism: no network/clock dependence — tokens signed with relative
  expiry, pool fully mocked.
- Tasks 1–3 carry no unit tests by design: git evidence (1), gates (2),
  docker + curl smoke (3). Real-DB integration tests arrive with Part 2
  migrations; checkpoints include a manual end-to-end against Docker.
- Task 7 (docs): reviewed against the diff + clean-clone smoke.

## Discovered Tasks

(empty until execution finds work the change did not cover)
