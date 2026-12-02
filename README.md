# Cancellation-save flow — a multi-tenant commerce slice

A subscriber wants to cancel. Before they do, the platform offers them a
pause, a smaller plan or a discount — and applying that offer must survive
retries, concurrent requests and a live schema change, on tables shared by
many merchants.

This repository is that slice, front to back: a fixed orders API, a
state-machine React flow, an expand/contract migration run under traffic,
and the write-ups that explain and prove each decision.

![The cancellation flow: start, offers, accept a 20% discount, confirm](docs/demo/preview.gif)

*The real flow against the running stack — start → offers → accept 20% off
→ confirm (8.5 s). [Full recording (mp4)](docs/demo/cancellation-flow.mp4).
Recorded by the **same spec and assertions** as the E2E test; only the
pacing is staged, no behavior is faked.*

## Run it

```bash
docker compose up --build
```

**Open http://localhost:8081** — the cancellation flow. No manual token
step: the stack mints its own dev token.

That is the whole reviewer path: Docker only. The stack migrates and seeds
itself on start.

<details>
<summary><b>Ports, probes, dev token and curl examples</b></summary>

- **Web UI: http://localhost:8081** (loopback-only) — the cancellation flow.
- API: http://localhost:3000 (loopback-only)
- Postgres 16: localhost:5432 (loopback-only), seeded with two merchants
- Liveness: `curl http://localhost:3000/healthz` → `{"status":"ok"}`
- Readiness: `curl http://localhost:3000/readyz` → `{"status":"ready"}`
  (503 `{"status":"unavailable"}` when the database does not answer)

The dev stack migrates and seeds on start — a documented dev convenience;
production would run migrations as a separate deploy step and never
auto-seed.

**Dev token (D028).** A one-shot `dev-token` service mints a 24 h
subscriber token (`m-1`/`s-1`) into a shared volume that nginx serves as
`/dev-token.json`; the page fetches it. This is a dev convenience, never a
production auth path. After 24 h, refresh it with
`docker compose run --rm dev-token`. For `curl`, mint inside the container
(no host Node needed):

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
Subscriptions: `sub-1` (`m-1`/`s-1`, plan `p-1-pro`, 40 days tenure →
eligible for all three offers) and `sub-2` (`m-2`/`s-2`, 10 days tenure →
ineligible). The web page shows `sub-1`.

</details>

## What the flow does

1. **Start** — the subscriber opens a cancellation. One open attempt per
   subscription, even under concurrent starts.
2. **Offers** — the API returns only what this subscriber is eligible for:
   pause, a smaller plan, or a discount. Eligibility is pure domain logic.
3. **Accept** — the offer applies exactly once. A retry with the same key
   replays the stored outcome; it never doubles the discount. The UI shows
   the effect immediately and rolls back if the server refuses.
4. **Confirm** — or they leave anyway, and the subscription cancels.

Every query is scoped to the authenticated merchant **and** subscriber.
Ids from the client are never trusted; a foreign id is a 404, not a leak.

<details>
<summary><b>API contract — routes, token rules, errors</b></summary>

| Route | Auth | Behavior |
|---|---|---|
| `GET /v1/orders?status=<s>` | Bearer JWT | 200 `{orders:[…]}` scoped to the token's merchant; `status` ∈ `pending\|paid\|refunded\|cancelled`; at most 100 rows, `ORDER BY id` |
| `GET /v1/subscriptions/:id` | Bearer + `subscriberId` | 200 `{subscription}` (id, plan, status, period dates, `paused_until`, `discount_percent`); 404 for a foreign subscription |
| `POST /v1/subscriptions/:id/cancellation` | Bearer + `subscriberId` | Start: 200 `{attempt, subscription}`; a repeat start returns the existing open attempt; 409 when the subscription is not active |
| `GET /v1/cancellation-attempts/:id/offers` | Bearer + `subscriberId` | 200 `{offers:[…]}` — only catalog offers passing the pure domain eligibility rules; 409 on a closed attempt |
| `POST /v1/cancellation-attempts/:id/accept` | Bearer + `subscriberId` | Body `{offerId}` + **required** `Idempotency-Key` header (opaque, ≤ 128 chars). 200 `{replayed, attempt, outcome}`; same key replays the stored outcome; a different key on an applied operation → 409; missing key → 400 |
| `POST /v1/cancellation-attempts/:id/confirm` | Bearer + `subscriberId` | 200 `{attempt, subscription}`; state-based idempotent (repeat returns the same result); 409 from confirmed/abandoned |
| `GET /healthz` | none | 200 `{status:"ok"}` — liveness only, no data, no DB |
| `GET /readyz` | none | DB `SELECT 1`: 200 `{status:"ready"}` / 503 `{status:"unavailable"}`, no internals |

**Token contract (D001/D018).** HS256; required `iss=zenith-api` and
`aud=subscriber-client`; maximum lifetime `exp − iat ≤ 24 h`;
`merchantId`/`subscriberId` must match `/^[\w-]{1,64}$/` (zero-width
characters rejected). Subscriber-scoped endpoints require the
`subscriberId` claim — a valid merchant-only token gets **403**. Scope is
derived only from verified claims; client-supplied ids never influence
data access, and a foreign id is a 404 (no existence leak).

Errors are generic by design: 400 invalid input / missing idempotency key,
401 missing or invalid token, 403 missing subscriber context, 404 foreign
resource, 409 state conflict, 413 oversized body, 415 unsupported media
type / content encoding, 500 internal error. Error responses never carry
stack traces, SQL, or row values; logs are message-only by design (a
driver message can still embed a SQL fragment — recorded limitation, and
the app-handler log shape is pinned by a test).

</details>

## What is proven, not claimed

| | Evidence |
|---|---|
| **Tests** | 162 API + 20 web (Vitest), 1 Playwright E2E asserting the **persisted** state through the API |
| **Live migration** | expand → backfill → contract under concurrent traffic: 52 reads / 52 writes / **0 errors**; an old-code INSERT after the contract step still works |
| **Query plan** | the listing's index covers predicate **and** order: at 200k rows, no Sort and no Filter (a two-column index left the planner walking the primary key — 200,002 rows removed, 15.3 ms) |
| **Concurrency** | 8 parallel accepts with one idempotency key → 8×200, discount applied **once**; 5 parallel starts → one attempt |
| **Core Web Vital** | median LCP **1806 ms** (lab, mobile profile), accessibility 1.00, CLS 0 |
| **Failure behavior** | `/readyz` 200 → 503 with the database stopped → 200, while `/healthz` stayed up |

One command runs every gate: `npm run gates` (typecheck, lint, tests,
both builds).

<details>
<summary><b>Running the tests, the E2E, the demos — and local development</b></summary>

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
real happy path against the compose stack (8.5 s, 1280×720, H.264, 61 kB).
The animated preview above is generated from it. Re-record and convert:

```bash
npm run demo:record
ffmpeg -y -i "$(find test-results -name video.webm | head -1)" \
  -c:v libx264 -crf 23 -pix_fmt yuv420p -movflags +faststart -an \
  docs/demo/cancellation-flow.mp4
ffmpeg -y -i docs/demo/cancellation-flow.mp4 \
  -vf "fps=10,scale=720:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer" \
  docs/demo/preview.gif
```

### Live migration demo

```bash
npm run demo:live-migration
```

Replays expand → backfill → contract on the dev database while concurrent
old-code-shaped traffic runs. Ordered steps, evidence and the rollback
story: [docs/migrations.md](docs/migrations.md). Dev database only.

### Local development (without the full stack)

```bash
npm ci                      # API deps, reproducible from the lockfile
npm --prefix web ci         # web deps (separate package, D026)
cp .env.example .env        # dev placeholders; never commit real secrets
docker compose up -d db     # Postgres only
npm run db:migrate          # ordered migrations, tracked, re-run is a no-op
npm run db:seed             # idempotent dev seed (base + offer catalog)
npm run dev                 # tsx watch on :3000
npm run token -- --merchant m-1 [--subscriber s-1]   # dev-only minter
```

Web dev server: `npm --prefix web run dev` (Vite on :5173). It proxies
`/v1` to the API on :3000 and `/dev-token.json` to the compose web service
on :8081 — so run the stack for the token, or use the composed UI directly.

Gates individually: `npm run typecheck` · `npm run lint` · `npm test` ·
`npm run build` · `npm run build:web`.

Note: `JWT_SECRET` must be at least 32 characters (HS256 key-strength
guard). A stale `.env` from an earlier commit fails fast at import —
re-copy from `.env.example`.

</details>

## Deliverables

| Part | What | Where |
|---|---|---|
| 1 | Fixed orders handler + every defect documented | [BUGS.md](BUGS.md) · `src/` |
| 2 | Migration, API, React flow | `db/migrations/`, `src/`, `web/` · [docs/migrations.md](docs/migrations.md) |
| 3 | Pipeline debug write-up + corrected workflow section | [docs/pipeline-debug.md](docs/pipeline-debug.md) |
| 4 | Unit + E2E tests, AI verification note | [VERIFICATION.md](VERIFICATION.md) |
| 5 | Security posture and measured performance | [SECURITY.md](SECURITY.md) · [PERF.md](PERF.md) |
| 6 | Backup/restore concept, rollback, on-call | [docs/backup-restore.md](docs/backup-restore.md) · [ON-CALL.md](ON-CALL.md) |
| opt | Technical questions Q3 / Q5 / Q6 | [docs/technical-questions.md](docs/technical-questions.md) |

<details>
<summary><b>What each document covers</b></summary>

- [BUGS.md](BUGS.md) — Part 1: every defect found in the provided handler,
  what it caused, the fix, and the test that pins it. The original buggy
  module is preserved as the repository's first commit; the fix landed
  incrementally on top.
- [docs/pipeline-debug.md](docs/pipeline-debug.md) — Part 3: the two root
  causes, which error block is a consequence, why the wrong fix order
  fails, and the corrected workflow section. The chain is reproduced on a
  throwaway Postgres; no CI workflow ships here (D037).
- [VERIFICATION.md](VERIFICATION.md) — Part 4: the accept-offer idempotency
  path as the part built most with a coding agent — what was produced, what
  was rejected/rewritten, and how it was proven before committing.
- [SECURITY.md](SECURITY.md) — Part 5: how the Part 1 bug class is prevented
  structurally, the authz model, secrets handling, OWASP Top 10 mapping and
  the disclosed residuals.
- [PERF.md](PERF.md) — Part 5: the measured LCP, bundle discipline, and the
  caching decision with its evidence and tradeoff.
- [docs/technical-questions.md](docs/technical-questions.md) — optional
  Q3/Q5/Q6, answered against this tree with real `EXPLAIN ANALYZE` plans.
- [ON-CALL.md](ON-CALL.md) — first-15-minutes checklist keyed to the
  shipped probes (`/healthz` liveness vs `/readyz` readiness), rollback
  steps (roll the app back, keep the database forward per
  [ADR 0004](docs/adr/0004-expand-contract-nullable.md)), known failure
  modes, and a blameless postmortem template.
- [docs/backup-restore.md](docs/backup-restore.md) — backup frequency,
  retention policy, RPO/RTO targets and the restore procedure we would
  actually run. **A concept: no restore drill was performed** (D034); the
  dev-stack commands are command-verified on a scratch database, and the
  dev stack itself runs no backup job.
- [docs/migrations.md](docs/migrations.md) — ordered expand/contract
  steps, the live-demo evidence and the rollback story.

</details>

## Key Decisions (with tradeoffs)

Full ledger: [docs/decision-log.md](docs/decision-log.md).

1. **Subscriber-scoped signed JWT (HS256), merchantId embedded** (D001,
   amended by D018). Stateless auth fits the subscriber-started flow and
   needs no session store; `iss`/`aud` and a 24 h lifetime cap are now
   enforced. Tradeoff: no kid/JWKS yet — secret rotation requires a
   restart.
2. **Tenant scoping as a structural layer, not route discipline** (D003,
   D015). Every data query goes through a repository that requires scope
   by type AND a runtime guard; the dependency rule points inward (domain
   knows nothing about express/pg). Tradeoff: more layers than a minimal
   patch — bought deliberately, because the original bug class (missing
   tenant filter) becomes unrepresentable rather than merely reviewed.
   The readiness probe is the one documented scope-free query (`SELECT 1`
   touches no tenant row).
3. **Validate both boundaries, fail closed** (D004, D007). zod at the
   request edge (allowlist) and at the response edge (row shape); a
   malformed row is a 500, never partial data. Tradeoff: a parse cost per
   request (the recorded probe measures the whole request: p50 0.84 ms /
   p95 1.36 ms; the parse share is not isolated) and an extra dependency;
   schema drift surfaces as an error instead of silent garbage.
4. **One-command isolated startup, web included** (D014, D026, D028). The
   reviewer path needs only Docker; the API image is prod-deps-only and
   non-root, the web image is unprivileged nginx with a same-origin `/v1`
   proxy (no CORS). The web app is a standalone package importing the
   isomorphic machine config across the package root. Tradeoff: image
   build time on first start, a cross-root import, and a dev-token
   bootstrap that must never become a production auth path.
5. **CQRS-lite: reads bypass the service layer** (D011). A listing has no
   domain logic to orchestrate, so the route talks to the repository
   directly — explicitly a first-implementation simplification, commented
   in the code. Commands go route → service → domain → repository.
   Tradeoff: two paths to learn; revisited when read logic grows.
6. **Eligibility as pure domain functions** (D019). Active-only, tenure
   ≥ 30 days, 90-day cooldown per accepted offer type, a cheaper active
   plan for downgrade; discount params come from the catalog. Unit-tested
   at the boundaries (29/30 days, 89/90 days) without a database.
   Tradeoff: the numbers are documented demo assumptions, not derived
   from data — a real product would tune them per merchant.
7. **Two-layer idempotency for accept** (D008, D020). A unique
   `(merchant_id, idempotency_key)` slot handles transport dedup (same key
   → replay the stored outcome); the business rule ("no second effect")
   is a pure domain invariant re-checked under `SELECT … FOR UPDATE` in
   the same transaction (different key on an applied operation → 409).
   Tradeoff: two mechanisms to understand, and the row lock serializes
   concurrent accepts — deliberate, because check-then-act without
   serialization is exactly the double-discount bug.
8. **Expand/contract, nullable variant** (D021). 001 pre-feature schema →
   002 expand (new tables + nullable columns) → 003 backfill → code
   switch → 004 contract (`SET DEFAULT 0` + `SET NOT NULL`). Tradeoff: a
   lighter contract step than a status-CHECK migration, chosen because it
   stays rollback-safe for old code (an INSERT without the new column
   works via the DEFAULT). Ordered steps, demo evidence and the rollback
   story: [docs/migrations.md](docs/migrations.md).
9. **One shared XState config for the lifecycle** (D013, D022, D029).
   `src/domain/cancellation-machine.ts` is isomorphic: the backend
   validates transitions statelessly against the persisted status, the
   frontend runs it as a child actor inside a UI wrapper machine that owns
   only UI states (loading/error/selecting). Tradeoff: an xstate
   dependency and a wrapper layer — bought to make backend/frontend state
   drift impossible instead of merely reviewed.
10. **Optimistic accept with a server reconcile** (D030). The UI projects
    the offer effect immediately, keeps a pre-accept snapshot for
    rollback on 409/500/network, and re-reads the subscription after a
    200 so the rendered state is server truth. The Idempotency-Key is
    generated once per logical operation and reused on retry. Tradeoff:
    the effect projection exists in the client too (documented and
    tested); a failed reconcile keeps the applied effect and warns rather
    than rolling back a change the server already persisted.

<details>
<summary><b>Assumptions and honest mocks</b></summary>

- **Status enum** `pending|paid|refunded|cancelled` is an assumption — the
  task provides no enum (D007).
- **Eligibility numbers are demo assumptions** (D019): 30-day tenure,
  90-day cooldown, 20% for 1 cycle, pause 30 days, downgrade to the
  cheaper seeded plan. Chosen and defended, not measured from data.
- **The "table is in use" premise is constructed.** Seed data plus
  simulated concurrent traffic stand in for production load. The demo was
  performed and its evidence recorded (52 reads / 52 writes / 0 errors,
  old-code INSERT after contract OK) — premise and performed work are kept
  separate in [docs/migrations.md](docs/migrations.md).
- **Pause resume is out of scope (honest mock).** Accepting a pause writes
  `paused_until`, but nothing un-pauses the subscription when it expires.
  What we would ship next: a scheduled job (or a lazy check on read) that
  restores `active` after `paused_until`. No such job exists here.
- **Pagination is a bound, not a contract.** `LIMIT 100` + `ORDER BY id`
  (D027) — a documented assumption, no cursor/keyset API yet.
- **Dev placeholder secrets.** `JWT_SECRET` in compose/.env.example is a
  documented placeholder, not a secret. Any real deployment MUST replace
  it; the minter refuses to run under `NODE_ENV=production`.
- **The dev-token bootstrap is dev-only** (D028). A real deployment needs
  a login/session flow; serving a minted token as a static file is a demo
  convenience, and the one-shot writer runs as root only because a fresh
  named volume is root-owned.
- **Connection pool ceiling.** The pg pool runs with the driver default
  (max 10 connections) — a concurrency ceiling, not a tuned value.
- **The Core Web Vital number is lab-only.** One LCP measurement, one
  device profile, simulated throttling, loopback stack; no field data and
  no INP. Conditions, before/after and limits:
  [docs/cwv-measurement.md](docs/cwv-measurement.md).
- **The UI keeps its own effect projection** (D030) for the optimistic
  render; the server remains authoritative and the UI reconciles after a
  successful accept.
- **The 90-day cooldown is implemented and unit-tested, but unreachable
  through the API in this slice.** Confirming cancels the subscription and
  nothing reactivates it, so a second attempt on the same subscription
  cannot start; the history read also filters `offer_accepted` attempts
  only, so a confirmed attempt's outcome would not count toward the
  cooldown. Recorded honestly rather than silently changed (ship-review
  observation).

What we would ship next: secret rotation (kid/JWKS), rate limiting,
keyset pagination, the pause-resume job, a real session/login for the web,
field CWV (RUM) including INP, and a tuned pool/load profile.

</details>

<details>
<summary><b>Repository layout</b></summary>

```
src/
  routes/        HTTP handlers (orders, subscriptions, cancellation)
  middleware/    requireAuth / requireSubscriber (JWT)
  services/      command orchestration (start, offers, accept, confirm)
  domain/        pure rules: eligibility, invariants, shared XState config
  repositories/  scope-enforcing data access + transaction/lock helpers
  scripts/       dev-only token minter
  validation.ts  zod boundary schemas
  db.ts          shared pg pool
  app.ts         app factory (healthz, readyz, json, routers, error handler)
  server.ts      listener
web/             standalone Vite + React + TS package (D026)
  src/           api client, UI wrapper machine, flow component, styles
  tests/         Vitest + Testing Library component/machine tests
  nginx.conf     static SPA + same-origin /v1 proxy + cache policy
tests/           Vitest + supertest (API)
e2e/             Playwright spec (compose stack)
db/migrations/   001 init · 002 expand · 003 backfill · 004 contract ·
                 005 covering index · 006 drop superseded index
db/seed*.sql     idempotent dev seed (base + offer catalog)
scripts/         migrate, seed, live-migration demo
specs/           living specs (merged at converge)
changes/         plan-first artifacts + review reports
docs/            decision log, ADRs, migrations, CWV measurement, demo,
                 backup/restore concept, pipeline debug, technical questions
BUGS.md          Part 1 defect report
VERIFICATION.md  Part 4 AI verification note
SECURITY.md      Part 5 posture, OWASP map, residuals
PERF.md          Part 5 CWV, bundle discipline, caching decision
ON-CALL.md       on-call checklist, rollback steps, postmortem template
Dockerfile       API image (multi-stage, non-root)
Dockerfile.web   web image (build stage -> unprivileged nginx)
```

</details>

## Status

**All six parts delivered and converged.** Gates green: 162 API tests +
20 web tests + 1 Playwright E2E spec. Each part's plan, tasks and review
reports are archived under `changes/archive/`; the verified behavior lives
in `specs/`.

The Part 2 ship review (four personas over the whole change) returned
**DEGRADE**: every BLOCK was closed and re-verified, and the remaining
optional findings are recorded residuals rather than silent gaps.

<details>
<summary><b>Per-part detail and recorded residuals</b></summary>

- **Part 1: converged.** 8 tasks plus remediation cycles; archived under
  `changes/archive/2026-12-02-part-1-orders-fix/`, deltas merged into
  `specs/`.
- **Part 2: converged.** 18 tasks (including the carries and the
  user-requested demo artifact) plus a ship-review remediation cycle.
  Code recheck cycle 2: PASS. Reports:
  `changes/archive/2026-12-02-part-2-cancellation-flow/reviews/`. Deltas
  merged into `specs/` (tenant-auth, orders-api, health,
  cancellation-flow, cancellation-ui, subscriptions, schema-migrations).
  ADRs 0003–0005 added.
- **Parts 3–5: converged.** `docs/pipeline-debug.md` (Part 3 analysis +
  corrected workflow section, chain reproduced on a throwaway Postgres),
  `VERIFICATION.md` (Part 4; the required unit and E2E tests already
  existed and are green), `SECURITY.md` and `PERF.md` (Part 5). One runtime
  change: the explicit SPA cache policy in `web/nginx.conf`, pinned by E2E
  header assertions (D039). Optional Q3/Q5/Q6 answered in
  `docs/technical-questions.md` with measured `EXPLAIN ANALYZE` evidence;
  the index finding was recorded there (D041) and shipped afterwards as a
  follow-up change (D042, see below). Deltas merged into
  `specs/assessment-docs/` and `specs/cancellation-ui/`; archived under
  `changes/archive/2026-12-02-part-3-5-verification-security-perf/`.
- **Part 6: converged (docs only).** `ON-CALL.md` and
  `docs/backup-restore.md` shipped; the ops-docs delta merged into
  `specs/ops-docs/`, archived under
  `changes/archive/2026-12-02-part-6-ops-docs/`. The backup/restore
  document is a concept with command-verified dev commands and **no
  performed drill** (D034) — stated in the document itself.

Recorded residuals: no OS image CVE scan and tag-pinned node bases; no
rate limiting, token revocation or database RLS; a merchant-wide
idempotency namespace; the E2E shares one dev fixture row (D032); the CWV
protocol limitation is lab-only and accepted (D036); backup/restore is
unproven by a drill (D034).

- **Follow-up: Q3 covering index (D042).** An independent fresh-context
  audit ranked the unshipped index finding the main deep-dive risk, so
  D041 was reopened. `005` creates `(merchant_id, status, id)`
  CONCURRENTLY, `006` drops the superseded two-column index; the runner
  gained a `-- migrate: no-transaction` directive (CONCURRENTLY cannot run
  in a transaction block). Verified at 200k rows: no Sort, no Filter.
  Archived under `changes/archive/2026-12-02-q3-covering-index/`.

</details>
