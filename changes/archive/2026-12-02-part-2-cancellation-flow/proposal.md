# Part 2 — subscription cancellation-save flow, end to end

## Goal

Build the cancellation-save flow front to back on the shared multi-tenant
schema: live expand/contract migration, four API actions (start, eligible
offers, idempotent accept, confirm) plus a supporting read, and a React
state-machine UI with optimistic update + rollback, a11y, and one measured
Core Web Vital.

## Context

Part 1 converged: JWT auth (subscriberId headroom), scope-enforcing
repository, zod boundaries, /healthz, one-command compose stack, 52 tests.
Living specs: tenant-auth, orders-api, health. The Part 2 foundation is
already in place; this change extends it.

Brief requirements: schema change shipped as a LIVE expand/contract
migration on an in-use table (no downtime, no data loss); every query
scoped to merchant AND subscriber from trusted auth; accept idempotent
(a retry must not apply the discount twice); UI driven by structured state
(not ad-hoc flags); one Playwright E2E (start → accept discount → confirm
state). The "table is in use" premise is constructed: seed data +
simulated concurrent traffic — premise separated from performed work
(FPF A.7), demo evidence recorded.

## Approach

Vertical slices, one task at a time: auth amendment → migrations (runner,
pre-feature schema, expand/backfill/contract + live demo) → domain
(eligibility, shared XState machine) → repositories → services (start /
offers / accept / confirm) → API routes → web (Vite scaffold, flow UI,
a11y + CWV) → Playwright E2E → carries → docs.

Rejected alternatives:

- status-column CHECK migration for the contract step — user chose the
  lighter nullable → SET NOT NULL DEFAULT variant (still a real contract
  step, rollback-safe for old code).
- Monorepo/workspaces for the web app — a standalone `web/` package with a
  relative import of the isomorphic machine config is simpler and keeps
  one compose command.
- Ad-hoc UI flags — the brief explicitly requires a state machine; D013
  already chose XState shared between backend and frontend.

## Decisions (user-approved 2026-12-02, logged on approval)

- Auth amendment first: iss/aud claims, max token lifetime 24h (exp−iat),
  merchantId/subscriberId format `/^[\w-]{1,64}$/` (zero-width rejected);
  secret entropy stays a documented production note → D018
- Eligibility (demo assumptions, documented): offers only for active
  subscriptions; tenure ≥ 30 days; 90-day cooldown per accepted offer
  type; downgrade requires a cheaper active plan; discount = 20% for
  1 cycle (catalog params). Pure domain functions, unit-tested without
  a DB → D019
- Idempotency contract: `Idempotency-Key` header required on accept
  (missing → 400), opaque ≤ 128 chars, unique (merchant_id,
  idempotency_key); same key → 200 replay of the stored outcome;
  different key on an applied operation → 409 via the domain invariant
  under SELECT ... FOR UPDATE (D008 two-layer design) → D020
- Expand/contract (nullable variant): 001 pre-feature schema → 002 expand
  (offer/attempt tables + nullable paused_until, discount_percent) →
  003 backfill (discount_percent = 0) → code switch → 004 contract
  (SET DEFAULT 0 + SET NOT NULL on discount_percent). paused_until stays
  nullable (NULL = not paused). Old code inserting without the new column
  keeps working via the DEFAULT — the rollback-safe property Part 6
  asks about → D021
- XState v5 shared machine in src/domain: states started →
  offers_presented → offer_accepted / confirmed / abandoned; events
  START, OFFERS_LOADED, ACCEPT, CONFIRM, ABANDON + failure transitions.
  Backend: stateless machine.transition against persisted attempt status.
  Frontend: wrapper machine adds UI-only states (loading/error/selecting)
  via @xstate/react → D022

## Decisions (proposed — logged on approval)

- Migration runner: `npm run db:migrate` (tsx script), schema_migrations
  tracking table, one transaction per migration, ordered db/migrations/*.sql.
  db/init.sql stand-in retired; dev seed moves to db/seed.sql (documented).
- Supporting read endpoint GET /v1/subscriptions/:id (CQRS-lite, D011) —
  the UI needs current state before starting; the brief's four actions
  are unchanged.
- Subscriber-scoped endpoints require the subscriberId claim; a valid
  merchant-only token → 403 (documented contract).
- Web: standalone web/ package (Vite + React + TS), imports the machine
  config from src/domain via a relative path (isomorphic, no Node deps);
  compose web service joins the one-command stack; dev proxy to api.
- Carries folded in: orders listing LIMIT 100 + ORDER BY id (documented
  assumption), /readyz readiness probe (DB SELECT 1, 200/503),
  log-shape pinning test.
- Pause resume (paused_until expiry) is out of scope: documented
  "would ship next" (scheduled job), honest mock per the brief.
- Part 4's VERIFICATION.md is a later change; the unit tests it asks for
  (eligibility, idempotency) are built here with the feature.
- Process (D023, user decision 2026-12-02): reviewers run once after the
  full implementation (ship fan-out + remediation), not per task; per-task
  gates stay mandatory; human checkpoints stay. Tradeoff recorded: later
  defect discovery, compensated by per-task gates.

## Notes

- Everything committed in English; no brief text, private paths, or
  harness metadata. Demo assumptions (eligibility numbers, seed,
  constructed "in-use" premise) documented as assumptions.
- Gates: typecheck, lint, unit tests, build; Playwright E2E for the flow;
  Lighthouse lab CWV with documented conditions (lab-only is possible
  locally — stated, not hidden).
- Deadline target Dec 07 (firm Dec 08 EOD).

## Annotations

Self-check A1–A6 (agent, 2026-12-02):

- A1: all 17 tasks have objectively checkable done-states (test names, gate
  commands, recorded evidence). Task 14's a11y criterion is an automated
  audit result, not a feeling. No unmeasurable tasks.
- A2: dependency order verified — 1→2→3→(4,5,6)→7→8→9→10→11→12→13→(14,15),
  16 depends on 10, 17 on 16; checkpoints after 1–3, 4–6, 7–9, 10–12,
  13–15. No forward references.
- A3: every behavior task has a test plan (unit/supertest/component/E2E);
  tasks 11/14 verified by compose smoke / Lighthouse evidence; task 17 by
  review + clean-clone smoke. Declared in Testing Strategy.
- A4: acceptance criteria are behavioral (status codes, exact-once effects,
  recorded numbers), not "works well".
- A5: approach matches active rows D001–D017 (D008 two-layer idempotency,
  D011 CQRS-lite with comment, D013 XState). The auth amendment extends
  D001's contract → D018 on approval; tenant-auth delta is MODIFIED in
  full. Pagination modifies orders-api listing → MODIFIED delta. No
  silent divergence.
- A6: initial draft had NO delta for UI behavior (tasks 11–14) — flagged
  and fixed: cancellation-ui capability added (machine-driven flow,
  optimistic+rollback, key reuse, a11y, CWV). All tasks now trace to a
  requirement; tasks 2/3/17 additionally carry assessment-mandated
  artifacts (migration files, docs) under schema-migrations.
