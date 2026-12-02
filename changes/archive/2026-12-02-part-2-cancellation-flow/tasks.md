# Tasks — part-2-cancellation-flow

Process (D023): tasks execute one at a time; a task is done when its gates
are green (typecheck/lint/test/build) and it is marked [x]. Fresh-context
reviewers run ONCE after the full implementation (4-persona ship fan-out
over the whole change + remediation loop). Human checkpoints between task
groups stay.

## Tasks

### 1. Auth amendment: iss/aud, max lifetime, id format (D018) — risk: high, size: S
- [x] Amend `src/middleware/auth.ts` (require iss/aud claims, exp−iat ≤ 24h, merchantId/subscriberId format `/^[\w-]{1,64}$/`) and `src/scripts/mint-token.ts` (sets the claims); update/add tests; tenant-auth delta carries the MODIFIED requirement.
Acceptance: tokens without iss/aud, lifetime > 24h, or zero-width/invalid ids → 401 (each tested) · valid amended tokens pass · gates green · Verify: `npm test && npm run typecheck && npm run lint` · Depends: none · Files: `src/middleware/auth.ts`, `src/scripts/mint-token.ts`, `tests/auth.test.ts`, `tests/orders-route.test.ts` (token helper), `README.md` (mint snippet)
Done 2026-12-02: 60/60 tests green (+8 amendment tests), gates green, image rebuilt and live-verified (amended token 200). Format-invalid subscriberId is dropped (merchant-only fallback), recorded.

### 2. Migration runner + pre-feature schema (001) + seed — risk: high, size: M
- [x] Add `scripts/migrate.ts` (schema_migrations tracking, one transaction per migration, ordered `db/migrations/*.sql`), `db/migrations/001_init.sql` (merchants, plans, subscribers, subscriptions, orders + Part 1 index), `db/seed.sql` (dev seed: 2 merchants, plans, subscribers, active subscriptions, the Part 1 orders). Retire `db/init.sql` (compose mount removed); document the assumption.
Acceptance: `npm run db:migrate` on an empty DB creates the full schema; re-run is a no-op · Part 1 live behavior preserved (tenant matrix, 52+ tests) · gates green · Verify: migrate on scratch DB + `npm test` + live curl · Depends: 1 · Files: `scripts/migrate.ts`, `db/migrations/001_init.sql`, `db/seed.sql`, `docker-compose.yml`, `package.json`, `db/init.sql` (removed)
Done 2026-12-02: scratch empty-DB proof (001 applied, re-run no-op, seed idempotent, 6 tables); shared volume migrated on api start; Part 1 matrix intact (m-1→o-1, m-2→o-3); 60/60 tests. Build issues found and fixed en route: Dockerfile build stage now COPYs scripts/; migration paths are cwd-based (compiled dist/scripts layout broke __dirname-relative resolution). Dev compose auto-migrates + seeds on start (documented dev convenience; production separates the steps).

### 3. Expand/backfill/contract (002–004) + live-migration demo — risk: high, size: M
- [x] Add `002_expand.sql` (cancellation_offers, cancellation_attempts, nullable paused_until/discount_percent), `003_backfill.sql` (discount_percent=0), `004_contract.sql` (SET DEFAULT 0 + SET NOT NULL); `docs/migrations.md` ordered steps (expand → backfill → switch → contract) + rollback story; `scripts/live-migration-demo.ts` runs concurrent read/write traffic against seeded subscriptions while migrations apply, records zero errors/no downtime.
Acceptance: demo runs green on the in-use seeded table (evidence recorded in docs/migrations.md) · after contract, an INSERT without discount_percent succeeds via DEFAULT (old-code compatibility proven) · gates green · Verify: `npm run db:migrate && npm run demo:live-migration` + psql checks · Depends: 2 · Files: `db/migrations/002_expand.sql`, `003_backfill.sql`, `004_contract.sql`, `docs/migrations.md`, `scripts/live-migration-demo.ts`, `package.json`, `db/seed-offers.sql` (split), `scripts/seed.ts`, `scripts/migrate.ts` (export runMigrations)
Done 2026-12-02: demo evidence {reads:52, writes:52, errors:0, old_code_insert_default_ok:true} recorded in docs/migrations.md with conditions; seed split into base + offers (catalog needs the expand table); gates 60/60.

### Checkpoint after tasks 1–3
- [ ] gates green · migrations + live demo work end-to-end · human review before continuing

### 4. Domain: eligibility rules (D019) — risk: normal, size: S
- [x] Add `src/domain/eligibility.ts`: pure `eligibleOffers(subscription, attemptHistory, catalog, now)` implementing active-only, tenure ≥ 30d, 90d cooldown per type, cheaper-active-plan for downgrade; demo-assumption comment. Unit tests without DB.
Acceptance: each rule has a passing boundary test (29d vs 30d, 89d vs 90d cooldown, no cheaper plan) · no imports from express/pg · gates green · Verify: `npm test -- eligibility && gates` · Depends: 3 · Files: `src/domain/eligibility.ts`, `tests/eligibility.test.ts`
Done 2026-12-02: 8 boundary tests (68 total green). Signature carries `plans` (downgrade needs price comparison) and `now` (clock-free tests) — recorded adjustment.

### 5. Domain: shared XState machine (D022) — risk: normal, size: M
- [x] Add xstate dependency; `src/domain/cancellation-machine.ts` (states started/offers_presented/offer_accepted/confirmed/abandoned, events START/OFFERS_LOADED/ACCEPT/CONFIRM/ABANDON + failure transitions, guards on context); unit tests via stateless `machine.transition`; isomorphic (no Node/DOM imports).
Acceptance: every legal transition and every rejected event tested · machine importable from a browser bundler (no node builtins) · gates green · Verify: `npm test -- cancellation-machine && gates` · Depends: 3 · Files: `src/domain/cancellation-machine.ts`, `tests/cancellation-machine.test.ts`, `package.json`, `package-lock.json`
Done 2026-12-02: 9 machine tests (77 total green). Implementation adjustment recorded: xstate 5.33's raw transition requires an actorScope, so the stateless backend facade is `applyEvent(persistedState, event)` via resolveState + actor rehydration (documented v5 pattern); D022 intent unchanged. `offers_presented` is transient (never persisted); ACCEPT guard requires a non-empty offerId.

### 6. Repositories: subscriptions, offers, attempts + transaction/lock helpers — risk: high, size: M
- [x] Add `src/repositories/{subscriptions,offers,attempts}.ts` with required scope `{merchantId, subscriberId}` (type + runtime guard, D003 pattern), parameterized SQL only; `withTransaction` + `lockSubscription` (FOR UPDATE) helpers in db.ts; unit tests with mocked pool.
Acceptance: every query binds merchant AND subscriber scope (tests assert SQL + values) · scope-less call is a type error and runtime throw · lock helper issues SELECT ... FOR UPDATE inside the transaction · Verify: `npm test -- repos && gates` · Depends: 3 · Files: `src/repositories/subscriptions.ts`, `offers.ts`, `attempts.ts`, `src/db.ts`, `tests/repos.test.ts`
Done 2026-12-02: 13 repo tests (90 total green). Adjustments recorded: scope guard + withTransaction live in repositories/{scope,transaction}.ts (pool injected as parameter for testability, db.ts unchanged); cooldown history reads outcome snapshots (acceptedAt inside outcome — no extra column, no applied-migration drift); setAcceptance claims the key slot atomically (WHERE key IS NULL + unique constraint).

### Checkpoint after tasks 4–6
- [ ] gates green · domain pure + repositories scoped · human review before continuing

### 7. Service: start cancellation + eligible offers — risk: normal, size: M
- [x] Add `src/services/cancellation.ts`: startCancellation (one open attempt per subscription, returns attempt + subscription snapshot), getEligibleOffers (loads subscription/history/catalog, calls domain eligibility). Unit tests with mocked repos.
Acceptance: repeat start returns the existing open attempt (no duplicate) · offers come only from the pure eligibility fn · scope enforced end-to-end (tests) · Verify: `npm test -- cancellation-service && gates` · Depends: 4, 5, 6 · Files: `src/services/cancellation.ts`, `tests/cancellation-service.test.ts`, `src/errors.ts`, `src/validation.ts` (row schemas), `src/repositories/offers.ts` (listPlans, Pool|PoolClient reads)
Done 2026-12-02: 9 service tests (99 total green). Read signatures widened to Pool|PoolClient for in-transaction consistency; typed AppError maps to generic client messages.

### 8. Service: idempotent accept (D008/D020) — risk: high, size: M
- [x] acceptOffer in the service: one transaction — claim the idempotency-key slot, lockSubscription FOR UPDATE, re-check domain invariant (canAccept), apply the offer effect (pause/downgrade/discount), record outcome snapshot; same key → replay stored outcome; invariant violation → 409; missing key → 400. Unit tests incl. concurrent-duplicate simulation.
Acceptance: retry with same key applies the effect exactly once and replays the outcome (test) · different key on applied operation → 409, no second effect (test) · all writes inside one transaction with the lock (test asserts call order) · Verify: `npm test -- accept && gates` · Depends: 7 · Files: `src/services/cancellation.ts`, `tests/accept-offer.test.ts`, `src/domain/invariants.ts`, `src/repositories/subscriptions.ts` (lock returns full row)
Done 2026-12-02: 15 accept tests (114 total green): key validation, cheap replay, 23505 race → replay + ROLLBACK, exact-once effects (pause/downgrade/discount), lock→claim→effect order, invariant 409s (different key, stacked discount, paused, cooldown, unknown offer, null claim, final states). canAcceptOffer is a pure domain fn (D008).

### 9. Service: confirm cancellation — risk: normal, size: S
- [x] confirmCancellation: state-based idempotent (repeat confirm → same result), subscription → cancelled via machine-validated transition, attempt → confirmed + completed_at; only from started/offer_accepted. Unit tests.
Acceptance: confirm from started and offer_accepted works; repeat is idempotent; confirm from confirmed/abandoned → 409 (tests) · gates green · Verify: `npm test -- confirm && gates` · Depends: 8 · Files: `src/services/cancellation.ts`, `tests/confirm-cancellation.test.ts`
Done 2026-12-02: 7 confirm tests (121 total green): machine-validated transition, one-transaction cancel, repeat replay without transaction, abandoned 409, both race paths (fresh confirmed → replay, fresh abandoned → 409 + ROLLBACK).

### Checkpoint after tasks 7–9
- [ ] gates green · full service layer works against mocked repos · human review before continuing

### 10. API routes: cancellation endpoints + subscriber-context guard — risk: high, size: M
- [x] Add `src/routes/cancellation.ts` (POST start, GET offers, POST accept with Idempotency-Key, POST confirm) + `src/routes/subscriptions.ts` (GET read, CQRS-lite comment); zod boundaries both directions; subscriberId claim required → 403 otherwise; mount in app.ts; supertest tests against real auth + mocked services/repos.
Acceptance: all four actions + read respond per delta scenarios (status codes, generic errors) · merchant-only token → 403 on subscriber endpoints · accept without key → 400 · Verify: `npm test && gates` · Depends: 9 · Files: `src/routes/cancellation.ts`, `src/routes/subscriptions.ts`, `src/validation.ts`, `src/app.ts`, `tests/cancellation-route.test.ts`, `src/middleware/auth.ts` (requireSubscriber), `db/seed.sql` (created_at fix)
Done 2026-12-02: 13 route tests (134 total green). LIVE smoke on the compose stack + real Postgres: offers [pause,downgrade,discount], accept → outcome 20%, same-key replay true, different-key 409, no-key 400, merchant-only 403, confirm → cancelled, repeat confirm idempotent, read reflects state. Seed bug found live: created_at defaulted to insert-time (tenure 0) — seed now sets explicit created_at; demo state reset after smoke.

### 11. Web scaffold: Vite + React + compose web service — risk: normal, size: M
- [x] Add `web/` package (Vite, React, TS, @xstate/react), subscription page reading GET /v1/subscriptions/:id with a dev token; compose web service (one command still starts everything); dev proxy to api; web typecheck/lint/build wired into gates.
Acceptance: `docker compose up --build` serves the page showing the seeded subscription · web gates green · machine config imports from src/domain without Node deps · Verify: compose up + curl page + web build · Depends: 10 · Files: `web/package.json`, `web/vite.config.ts`, `web/src/main.tsx`, `web/src/App.tsx`, `docker-compose.yml`, `Dockerfile.web`, `package.json`
Done 2026-12-02: standalone web/ (Vite 8 + React 19 + TS 7 + @xstate/react 6, own lockfile); the shared config is imported across the package root and exercised in the browser bundle (page renders the machine's initial state `started`). Compose one-command stack is now db + api + dev-token + web: unprivileged nginx serves the SPA and proxies /v1 same-origin (no CORS), host port 8081 (8080 taken locally). Dev-token bootstrap → D028: a one-shot service reuses the api image to mint a 24h subscriber token into a shared volume served as /dev-token.json. Gates green: root+web typecheck, lint (37 files), 134 tests, api build, web build. Live smoke: browser renders seeded sub-1 (p-1-pro, active, 0%), proxied read 200, no-token 401. Root `build` stays API-only (the api image builds without web deps); `build:web` and `gates` chain the web package. `.dockerignore` now excludes nested node_modules/dist.

### 12. Web: start + offers UI on the shared machine — risk: normal, size: M
- [x] Frontend wrapper machine (UI states loading/error/selecting around the shared domain config); cancel button → start → offers list rendered from the API; keyboard-navigable, labeled controls.
Acceptance: flow start → offers works in the browser against the live API · wrapper uses the shared config (no duplicated lifecycle) · loading/error states rendered · Verify: manual browser smoke + web build + component test · Depends: 11 · Files: `web/src/machine.ts`, `web/src/CancellationFlow.tsx`, `web/src/api.ts`
Done 2026-12-02: wrapper composition → D029 (parent UI machine invokes the shared config as a child actor, mirrors its state via onSnapshot, forwards OFFERS_LOADED with sendTo; src/domain unchanged). UI states idle/starting/loadingOffers/selecting/error; offers render as one native radio group inside a labeled fieldset (platform keyboard navigation, no custom handler). Gates green: root+web typecheck, lint 42 files, 134 root + 8 web tests (4 machine-level incl. shared-child state assertions and retry targeting, 4 component incl. loading/error/retry/empty), api+web build. Live browser smoke on the compose stack: Cancel subscription → 3 labeled offers (pause 30d / downgrade p-1-basic / 20% off 1 cycle), ArrowDown moves focus+selection to the next radio; DB shows exactly one started attempt, subscription untouched; demo state reset after smoke.

### Checkpoint after tasks 10–12
- [x] gates green · API + UI flow works end-to-end in the browser · human review before continuing
Approved 2026-12-02: 134 root + 8 web tests, lint 42 files, typecheck/build green; one-command compose stack healthy; live browser smoke (start → 3 labeled offers, ArrowDown moves focus+selection); DB held exactly one started attempt; demo state reset. Commits 1d42e2d / f97903a / 0f2441b pushed.

### 13. Web: accept with optimistic update + rollback, confirm — risk: normal, size: M
- [x] Accept offer: optimistic UI applies the effect immediately, rolls back on failure (409/500/network) with an error message; Idempotency-Key generated once per operation and reused on retry; confirm action renders the final state; aria-live announcements.
Acceptance: optimistic apply + rollback verified (forced-failure test) · retry reuses the same key (test) · confirm shows cancelled state · Verify: component tests + browser smoke · Depends: 12 · Files: `web/src/CancellationFlow.tsx`, `web/src/machine.ts`, `web/src/api.ts`, `web/tests/flow.test.tsx`
Done 2026-12-02: D030 logged (UI-only projection + server reconcile; key once per operation via crypto.randomUUID, reused on retry, new offer → new key). Rollback restores the pre-accept snapshot on 409/500/network; a failed reconcile keeps the applied effect and warns instead of lying. Domain events reach the shared child only after the server confirms them — found while testing: the shared config has no ACCEPT_FAILURE exit from offer_accepted, so an optimistic ACCEPT could not be undone; the lifecycle now stays server truth (src/domain unchanged). Confirm renders the cancelled state; one always-mounted polite live region announces every step, errors use role=alert. Subscription summary moved into the flow component (one rendered source of truth; App.tsx adjusted). Gates green: 134 root + 20 web tests (10 new flow tests incl. forced 409/500/network rollback, key reuse, new-key-on-new-offer, confirm, failed reconcile; 2 machine tests pin the shared-child invariant). Live browser smoke on the compose stack: accept → Discount 20% (server reconcile), confirm → Status cancelled; DB verified cancelled + discount_percent 20 + attempt confirmed with key/outcome/completed_at; demo state reset afterwards.

### 14. A11y pass + one CWV measurement — risk: normal, size: S
- [x] A11y: focus management across steps, labels, contrast, aria-live; measure one Core Web Vital (LCP) with Lighthouse lab on the cancellation page; record tool/version, device/network profile, window, and the number in docs (PERF.md source material).
Acceptance: no critical a11y violations (axe or Lighthouse a11y audit) · CWV number recorded with the full conditions triple · gates green · Verify: Lighthouse run + recorded output · Depends: 13 · Files: `web/src/*` (a11y fixes), `docs/cwv-measurement.md`
Done 2026-12-02: D031 logged (npx Lighthouse 13.6.0, no repo dep; minimal CSS). Focus management across steps (first offer after start, retry after a failed accept, confirm after accept, final message after confirm), one always-mounted polite live region, role=alert errors, computed WCAG AA contrast ratios recorded in web/src/index.css. Measurement: docs/cwv-measurement.md carries tool/version (Lighthouse 13.6.0, Chrome 158.0.8127.89 headless), device/network profile (mobile 412x823 DPR 1.75, simulated RTT 150 ms / 1638.4 kbps / CPU 4x), window (3 runs per build, 2026-12-02 13:13-13:16 UTC, median) and the number. The measurement exposed a real defect: the bundle was served uncompressed (271,550 B) — nginx gzip cut it to 99,357 B and median LCP 2706 ms → 1806 ms (-33%), perf score 0.96 → 1.00; before/after both recorded. A11y audit (axe-core via Lighthouse) 1.00 with zero failing audits in all 6 runs. Keyboard-only path verified in a real browser (Tab/Enter/ArrowDown, focus asserted at every step). Lab-only locally is stated, with limits and what we would ship next. Gates green: 134 root + 20 web tests, lint 44 files, typecheck/build.

### 15. Playwright E2E: start → accept discount → confirm state — risk: normal, size: M
- [x] Add Playwright (dev dep), one E2E spec against the compose stack: mint token, open page, start cancellation, accept the discount offer, assert the resulting subscription state shows the discount; CI-runnable command.
Acceptance: E2E passes headless against `docker compose up` stack · asserts the persisted outcome via API, not only UI text · `npm run test:e2e` documented · Verify: `npm run test:e2e` · Depends: 13 · Files: `playwright.config.ts`, `e2e/cancellation.spec.ts`, `package.json`
Done 2026-12-02: D032 logged. @playwright/test 1.65.2 (root dev dep), one spec, workers=1 (the flow mutates one seeded row). webServer runs `docker compose up --build` with reuseExistingServer, so the command is self-sufficient from a clean clone; beforeAll resets the dev fixture via the documented SQL. Assertions read the persisted subscription back through the API (discount_percent 20 + status active after accept; status cancelled + discount retained after confirm), not only UI text. Verified three ways: warm run passed (627 ms), repeat run passed (reset proven: DELETE 1), and COLD start with the stack down — webServer built and started db+api+web, test passed (18.7 s total). README documents `npx playwright install chromium` + `npm run test:e2e`. Gates green: typecheck (e2e + config included), lint 46 files, 134 root + 20 web tests, builds. test-results/playwright-report gitignored and dockerignored (traces embed host paths).

### Checkpoint after tasks 13–15
- [x] gates green · E2E + CWV + a11y evidence recorded · human review before continuing
Approved 2026-12-02: 134 root + 20 web tests, lint 46 files, typecheck (incl. e2e), api+web build, E2E green (warm, repeat, and cold start where webServer built and started the stack). LCP median 1806 ms with the full conditions triple in docs/cwv-measurement.md; a11y 1.00 with zero failing audits across 6 Lighthouse runs plus a keyboard-only browser path. Demo artifact docs/demo/cancellation-flow.mp4 (discovered task 18). Commits 525898f / bf97cd5 / 82aeab9 / a18f54f pushed. Tasks 16–17 and the ship review stay with the originating session.

### 16. Carries: pagination, /readyz, log-shape pinning — risk: normal, size: S
- [x] Orders listing: LIMIT 100 + ORDER BY id (documented assumption, orders-api MODIFIED delta); /readyz readiness probe (DB SELECT 1 → 200/503, health ADDED delta); pin the app-handler log shape with a test where reachable or record honestly.
Acceptance: listing bounded + ordered (test) · /readyz 503 when DB unreachable (test) · log-shape pinned or recorded · Verify: `npm test && gates` · Depends: 10 · Files: `src/routes/orders.ts`, `src/repositories/orders.ts`, `src/app.ts`, `tests/*`, deltas
Done 2026-12-02: listing SQL now `ORDER BY id LIMIT 100` (documented assumption in the repo comment; the repo test pins the exact SQL and parameter binding). /readyz added in app.ts through a new scope-free repository probe `src/repositories/health.ts` (SELECT 1; D003 has nothing to scope, and no route issues raw SQL); deliberately NOT the container healthcheck (D016). Log shape PINNED by a test on the reachable path: the subscriptions read rethrows non-AppError → the app handler's 500 branch must log exactly one message string (asserted call args), never the error object. Gates green: 138 root (+4) + 20 web tests, lint 47 files, typecheck/build. LIVE proof on the compose stack: /readyz 200 → db stopped → 503 {"status":"unavailable"} with no internals → db started → 200, while /healthz stayed 200 throughout and the API survived the DB outage; scoped orders listing still 200.

### 17. Docs: README + migration steps final — risk: normal, size: S
- [x] README: web run commands, new endpoints contract, Key Decisions additions (eligibility/idempotency/migration/XState with tradeoffs), assumptions updated (demo rules, pause-resume mock, pagination); docs/migrations.md final ordered steps + demo evidence + rollback story.
Acceptance: every claim matches the tree and recorded evidence · run commands work from clean clone · English only, no private paths · Verify: manual review + clean-clone smoke · Depends: 16 · Files: `README.md`, `docs/migrations.md`
Done 2026-12-02: README rewritten to the shipped state — web quick start (port 8081, dev-token bootstrap D028 with the 24h refresh command), local dev incl. `npm --prefix web ci` and the Vite proxy targets, `npm run gates`, the full endpoint table (orders bound/order, subscription read, start/offers/accept/confirm, healthz/readyz), the amended token contract (iss/aud/24h/id format/403), 10 Key Decisions with tradeoffs (D001/D018, D003/D015, D004/D007, D014/D026/D028, D011, D019, D008/D020, D021, D013/D022/D029, D030), assumptions updated (demo eligibility numbers, constructed in-use premise with recorded evidence, pause-resume honest mock, LIMIT 100 bound, lab-only CWV, UI effect projection), repository layout and Status matching the tree. docs/migrations.md: step 3 names the actual code switch, and clarifies that compose applies all four files on start while the ordered sequence under traffic is exercised by the demo script. Claims cross-checked: probe p50 0.84/p95 1.36 ms traced to the archived Part 1 evidence; test counts to the gate output; ports/scripts to compose and package.json. CLEAN-CLONE SMOKE performed: fresh `git clone` into a temp dir, `npm ci` + `npm --prefix web ci` + `npm run gates` green (138 + 20), then `docker compose up --build -d` on fresh volumes → auto-migrate + seed + one-shot token, page 200, /readyz 200, subscription read 200 (seeded sub-1), scoped orders 200; clone volumes removed and the working stack restored. English only, no private paths.

## Testing Strategy

- Unit (Vitest): eligibility boundary values (29/30d, 89/90d, cheaper-plan),
  machine transitions (legal + rejected), accept idempotency (same-key
  replay, different-key 409, concurrent duplicate), confirm idempotence,
  repository scope binding, auth amendment rejections.
- HTTP-level (supertest): endpoint contracts, 403 subscriber-context,
  400 missing key, generic errors.
- Web component tests (Vitest + Testing Library): optimistic apply +
  rollback, key reuse on retry, machine wrapper states.
- E2E (Playwright, one spec): start → accept discount → confirm state
  against the compose stack, asserting the persisted outcome via API.
- Live migration demo: concurrent traffic during expand/contract, zero
  errors recorded; old-code INSERT compatibility after contract.
- CWV: Lighthouse lab, one vital (LCP), full conditions triple recorded.
- Determinism: unit tests mock pool/clock (eligibility takes `now` as a
  parameter); E2E uses the seeded stack.

## Remediation — ship review cycle 1

### Fix C2-F1 (cycle 1) — serialize startCancellation (required, BLOCK)
- [x] Finding: `startCancellation` read the open attempt and inserted on the pool outside a transaction, with no lock and no partial unique index — two concurrent starts could create two open attempts, contradicting the cancellation-flow delta ("at most one open attempt per subscription").
Fix: one `withTransaction` with `lockSubscription` (SELECT … FOR UPDATE) FIRST, then the open-attempt check and the insert on the same client — the D008 pattern already used by acceptOffer. No new DB constraint (D008 keeps business rules out of constraints).
Evidence: 3 new unit tests (lock-before-check-before-insert order on one client + BEGIN/COMMIT; ROLLBACK + release on insert failure; a later start returns the committed attempt, never a second insert). The 4 existing start tests moved from `getSubscription` to `lockSubscription` because the delta requires the serialized path — a spec-based change, not a tweak to pass. LIVE concurrency probe on the compose stack: 5 parallel POST starts → all 200, all the same attempt id, `count(*) = 1` open attempt in the DB (35 ms elapsed). Gates green afterwards.

### Fix C7-F2 (cycle 1) — stale liveness comment (optional, DEGRADE)
- [x] Finding: the comment above `/healthz` still called readiness a "Part 2 decision" while `/readyz` sits four lines below. Fix: the comment now points at `/readyz` (D016/D027).

### Doc corrections from ship observations (cycle 1)
- [x] D035 logged: the shared config defines no `START` event (D022's enumeration was aspirational; the decision stands). README assumptions now record that the 90-day cooldown is unreachable through the API in this slice (confirm cancels the subscription; the history read filters `offer_accepted` only) — documented, not silently changed.

### Fix T2/T3/T4-F2 (cycle 1) — concurrent same-key accept must replay 200 (required, BLOCK)
- [x] Finding: 6 parallel accepts with one Idempotency-Key gave 1×200 + 5×409. The loser waited on the subscription lock, then re-checked eligibility against a stale pre-lock attempt snapshot; the 90-day cooldown removed the offer → 409. The existing "concurrent same-key race" test mocked a 23505 the live flow never reaches, so it proved nothing (T3).
Fix: re-read the attempt AFTER the lock; the fresh row decides replay vs conflict (same key → replayResult, different key on a non-started attempt → 409). The mocked-23505 test stays (it covers the cross-attempt unique race) and 4 new tests cover the real paths.
Evidence: LIVE 6-way same-key probe → 6×200 (1 apply + 5 replays), discount_percent 20 exactly once, 1 attempt / 1 key. Commit 3414315.

### Fix T2/T4-F3 (cycle 1) — six spec scenarios had no automated test (required, BLOCK)
- [x] Added: subscription read owned 200 / foreign 404 / malformed-row 500 (tests/app.test.ts, row values never logged); merchant-only 403 on offers, accept, confirm and the read (tests/cancellation-route.test.ts); migration runner ordered application + tracking table + re-run no-op + ROLLBACK on failure (tests/migrate.test.ts, 4 tests); applyPause/applyDowngrade/applyDiscount SQL text + parameter binding + scope-less rejection, and the /readyz probe SQL `SELECT 1` (tests/repos.test.ts). Gates: 160 api + 20 web tests.

### Fix S3-F1/F2/F4 (cycle 1) — auth and idempotency hardening (optional, DEGRADE → fixed)
- [x] F1: a future `iat` shrank exp−iat and bypassed the 24h cap → reject iat beyond a 60s skew allowance; LIVE +30d → 401, +30s → 200; 2 new auth tests. F2: a 23505 whose winner is outside this subscriber's scope (merchant-wide key namespace) answered 500 → now a generic 409; test added. The schema alternative (subscriber_id in the unique index) was NOT taken: it would contradict D020 and needs a superseding row. F4: the cheap replay path ignored the path attempt id → 409 when the key's attempt differs; test added. Commit 3414315.

### Fix S5-F3 (cycle 1) — base image pinning (optional, DEGRADE → partially fixed)
- [x] Dockerfile.web runtime base pinned by digest (nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56a…); image rebuilt and the page verified 200. `npm audit` re-run and recorded: 0 vulnerabilities in the root tree and in web/. NOT done: an OS-image scan (no scanner in this toolchain) and digest-pinning the node:22-alpine build bases — recorded as residual, "would ship next".

### Disposition: test-F4 (optional, DEGRADE) — E2E fixture shares one dev row
- [x] Recorded, not changed: D032 chose the shared-row reset over an E2E-only seed. Two concurrent `npm run test:e2e` runs against one stack interfere (the reviewer observed a 404 after a parallel reset). The spec is single-worker; cross-process isolation would need dedicated fixtures. Documented here and in the spec comment.

### Disposition: webperf W3 (optional, DEGRADE) — LCP bimodality, sequential before/after
- [x] Accepted by user decision (D036): the interleaved re-measurement was NOT performed. docs/cwv-measurement.md now records the reviewer's two modes (752 vs 1806/1804 ms), states that the 900 ms gzip delta is confounded with the mode switch, and keeps the independently verified transfer-size reduction. The experimental no-gzip container was removed.

### Delta text correction (ship test-engineer note)
- [x] The cancellation-flow delta said "claim the slot, lock the subscription row"; the verified code locks FIRST and claims second (pinned by tests). Delta wording corrected to match behavior before the converge merge.

### Fix security-recheck observation (cycle 1) — pre-lock status decision race
- [x] Observation: the pre-lock attempt read decided 409 on status, so a winner committing between the cheap key lookup and that read could reject a same-key duplicate that must replay. Fix: the pre-lock read now ONLY resolves the subscription to lock; every key/status decision happens after the lock, on the fresh row. Guard: a new test where the cheap lookup misses and both reads show the committed winner with the same key → replay 200, no claim, no effect. LIVE 8-way same-key probe after the fix → 8×200, discount applied once. tenant-auth delta now carries the future-iat rule (60s skew) and a future-dated issuance scenario.

### Fix code-recheck F2 (cycle 1) — 23505 replay must bind the path attempt (optional, DEGRADE → fixed)
- [x] Finding: the unique-violation catch path replayed the key's winner without the attempt-id binding the cheap path already had; a key committing on another attempt could return that attempt's outcome with 200. Fix: the same `id !== attemptId` check in the catch path, mismatch → 409. Guard test added (23505 winner on a-2 for a request on a-1 → 409). Delta gains the "key bound to its attempt" scenario. Commit 6d32e4d. Limits: unit guard only — a live probe of this branch needs a same-key race across two attempts, and the winner's effect makes the second ineligible before the claim (recorded by the reviewer).

### Code-recheck cycle 2 observations (non-blocking, closed before converge)
- [x] Delta order corrected to the verified code order (lock → re-read → re-check invariant → claim → apply → record); the concurrent scenario now cites both probes (6-way at cycle 1, 8-way after the pre-lock fix); this entry records the 23505 binding fix in tasks.md.

## Discovered Tasks

### 18. Demo recording of the cancellation flow (user-requested 2026-12-02) — risk: normal, size: S
- [x] Record the real happy-path flow (start → offers → accept discount → confirm) as a video artifact committed under `docs/demo/`, with a reproducible re-record command and a README link. Approved by the user as an out-of-plan artifact; D033.
Acceptance: the video shows the real flow against the compose stack (no staged behavior) · frames carry no private/local context · `npm run demo:record` reproduces it · gates stay green · Verify: recorded mp4 + frame inspection + gates
Done 2026-12-02: a `demo` Playwright project runs the SAME spec and assertions with video capture and slowMo pacing (timing only, no behavior staged); ffmpeg converts the webm to H.264 mp4. Frames inspected before committing: demo subscription data only, no host paths, usernames, or tooling chrome. README links the artifact and the re-record command.

## Converge (2026-12-02)

All 18 tasks plus the cycle-1 remediation entries are [x]. Full gate suite
re-run green: typecheck (api + web), lint 48 files, 162 api tests + 20 web
tests, api build, web build, Playwright E2E. Ship fan-out (4 personas) +
rechecks: code PASS (cycle 2), test DEGRADE (T6 accepted, D032), security
DEGRADE (S5 residual recorded), webperf DEGRADE (W3 accepted, D036) →
aggregate DEGRADE, no open BLOCK. Deltas merged into specs/ (tenant-auth,
orders-api, health, cancellation-flow, cancellation-ui, subscriptions,
schema-migrations); ADRs 0003–0005 written and linked from D008/D013/D020/D021.
This folder is archived to changes/archive/2026-12-02-part-2-cancellation-flow/.
