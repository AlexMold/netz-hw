# Orders API — a multi-tenant commerce slice

Part 1 of the full-stack assessment: the provided orders handler is fixed
and rebuilt on a tenant-safe foundation (JWT auth, scope-enforcing
repository, validated boundaries). The original buggy module is preserved
as the first commit; the fix landed incrementally on top. Per-defect
documentation: [BUGS.md](BUGS.md). Parts 2–6 (cancellation-save flow,
pipeline debug, verification, security/perf, ops docs) build on this
foundation — see Status below.

## Quick start (Docker only, one command)

```bash
docker compose up --build
```

- API: http://localhost:3000 (loopback-only)
- Postgres 16: localhost:5432 (loopback-only), seeded with two merchants
- Liveness: `curl http://localhost:3000/healthz` → `{"status":"ok"}`

Mint a dev token **inside the container** (no host Node needed):

```bash
docker compose exec api node -e "
const { SignJWT } = require('jose');
new SignJWT({ merchantId: 'm-1', subscriberId: 's-1' })
  .setProtectedHeader({ alg: 'HS256' })
  .setIssuer('zenith-api')
  .setAudience('subscriber-client')
  .setIssuedAt()
  .setExpirationTime('1h')
  .sign(new TextEncoder().encode(process.env.JWT_SECRET))
  .then(t => console.log(t));
"
```

List the current merchant's orders:

```bash
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3000/v1/orders?status=paid"
```

Seeded data: merchant `m-1` has orders `o-1` (paid) and `o-2` (pending);
merchant `m-2` has `o-3` (paid). A token for `m-1` never sees `o-3`.

## Local development

```bash
npm ci                      # reproducible install from the lockfile
cp .env.example .env        # dev placeholders; never commit real secrets
docker compose up -d db     # Postgres only
npm run dev                 # tsx watch on :3000
npm run token -- --merchant m-1 [--subscriber s-1]   # dev-only minter
```

Gates: `npm run typecheck` · `npm run lint` · `npm test` · `npm run build`.

Note: `JWT_SECRET` must be at least 32 characters (HS256 key-strength
guard). A stale `.env` from an earlier commit fails fast at import —
re-copy from `.env.example`.

### End-to-end test

```bash
npx playwright install chromium   # once per machine
npm run test:e2e                  # starts the compose stack, or reuses a running one
```

One spec: start → accept the discount offer → confirm, asserting the
persisted subscription state through the API, not only through UI text.
It resets the seeded demo subscription first, so the run is repeatable.
Observed behavior: the containers stay up after the run (the Docker daemon
owns them, not the `docker compose up` process Playwright supervises) —
stop them with `docker compose down` when you are done.

### Demo recording

[docs/demo/cancellation-flow.mp4](docs/demo/cancellation-flow.mp4) — the
real happy path against the compose stack: start → offers → accept the
discount → confirm (8.5 s, 1280×720, H.264, 61 kB).

It is recorded by the **same spec and assertions** as the E2E test, in a
`demo` project that adds only video capture and pacing (`slowMo`) — no
behavior is staged. Re-record and convert:

```bash
npm run demo:record
ffmpeg -y -i "$(find test-results -name video.webm | head -1)" \
  -c:v libx264 -crf 23 -pix_fmt yuv420p -movflags +faststart -an \
  docs/demo/cancellation-flow.mp4
```

## API contract

| Route | Auth | Behavior |
|---|---|---|
| `GET /v1/orders?status=<s>` | Bearer JWT | 200 `{orders:[…]}` scoped to the token's merchant; `status` ∈ `pending\|paid\|refunded\|cancelled` |
| `GET /healthz` | none | 200 `{status:"ok"}` — liveness only, no data, no DB |

Errors are generic by design: 400 invalid status / malformed body,
401 missing or invalid token, 413 oversized body, 415 unsupported
media type / content encoding, 500 internal error. Error responses never
carry stack traces, SQL, or row values; logs are message-only by design
(a driver message can still embed a SQL fragment — recorded limitation).

The JWT carries a required `merchantId` claim and an optional
`subscriberId` claim (headroom for the Part 2 subscriber flow). Scope is
derived only from verified claims — client-supplied ids are ignored.

## Key Decisions (with tradeoffs)

Full ledger: [docs/decision-log.md](docs/decision-log.md).

1. **Subscriber-scoped signed JWT (HS256), merchantId embedded** (D001).
   Stateless auth fits the subscriber-started flow and needs no session
   store. Tradeoff: no kid/JWKS yet — secret rotation requires a restart;
   iss/aud and a max token lifetime are deferred to the Part 2 auth
   amendment (recorded, not silent).
2. **Tenant scoping as a structural layer, not route discipline** (D003,
   D015). Every query goes through a repository that requires `merchantId`
   by type AND a runtime guard; the dependency rule points inward (domain
   knows nothing about express/pg). Tradeoff: more layers than a minimal
   patch — bought deliberately, because the original bug class (missing
   tenant filter) becomes unrepresentable rather than merely reviewed.
3. **Validate both boundaries, fail closed** (D004, D007). zod at the
   request edge (allowlist) and at the response edge (row shape); a
   malformed row is a 500, never partial data. Tradeoff: a parse cost per
   request (the recorded probe measures the whole request: p50 0.84 ms /
   p95 1.36 ms; the parse share is not isolated — see tasks.md Evidence)
   and an extra dependency; schema drift surfaces as an error instead of
   silent garbage.
4. **One-command isolated startup via docker compose** (D014). The
   reviewer path needs only Docker; the runtime image is prod-deps-only,
   non-root, NODE_ENV=production. Tradeoff: image build time on first
   start; a mise-based entry point was rejected as an extra prerequisite.
5. **CQRS-lite: reads bypass the service layer** (D011). A listing has no
   domain logic to orchestrate, so the route talks to the repository
   directly — explicitly a first-implementation simplification, commented
   in the code. Part 2 commands go route → service → domain → repository.
   Tradeoff: two paths to learn; revisited when read logic grows.

## Assumptions and honest mocks

- **Status enum** `pending|paid|refunded|cancelled` is an assumption — the
  task provides no enum. Documented in the decision log (D007).
- **`db/init.sql` is a stand-in, not a migration.** It creates the minimal
  orders table (the provided columns) plus a merchant-first index and
  two-merchant seed. The real pre-feature schema and the live
  expand/contract migration arrive in Part 2. The "table is in use"
  premise is constructed: seed data stands in for live traffic; the
  concurrent-request simulation is planned for the Part 2 migration demo
  and has not been performed yet. Premise and performed work are kept
  separate.
- **Dev placeholder secrets.** `JWT_SECRET` in compose/.env.example is a
  documented placeholder, not a secret. Any real deployment MUST replace
  it; the minter refuses to run under NODE_ENV=production.
- **No pagination yet.** The listing has no LIMIT/ORDER BY — a recorded
  Part 2 decision, not an oversight.
- **`/healthz` is liveness only.** Readiness (DB reachability) is a
  separate Part 2 decision.
- **Connection pool ceiling.** The pg pool runs with the driver default
  (max 10 connections); a concurrency ceiling, not a tuned value — load
  testing arrives with Part 2.

What we would ship next: real migrations, pagination + stable ordering,
a readiness probe, secret rotation (kid/JWKS), iss/aud + max token
lifetime, rate limiting, and pinning the remaining unpinned log-shape
clauses (recorded in the review reports).

## Repository layout

```
src/
  routes/        HTTP handlers (orders)
  middleware/    requireAuth (JWT), app error handling in app.ts
  repositories/  scope-enforcing data access
  scripts/       dev-only token minter
  validation.ts  zod boundary schemas
  db.ts          shared pg pool
  app.ts         app factory (healthz, json, router, error handler)
  server.ts      listener
tests/           Vitest + supertest (52 tests)
db/init.sql      dev schema stand-in + seed
specs/           living specs (merged at converge)
changes/         plan-first artifacts + review reports
docs/            decision log (ADRs land at converge)
```

## Status

Part 1: tasks 1–8 implemented; every task passes a fresh-context review
gate before it is marked done (reports and remediation cycles in
`changes/archive/2026-12-02-part-1-orders-fix/reviews/`). Parts 2–6 in progress.
