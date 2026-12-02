# Part 1 — fix the orders module on a tenant-safe foundation

## Goal

Fix every defect in the provided orders handler and rebuild it on a reusable
tenant-safe foundation: JWT auth, a scope-enforcing repository layer, and
validated request/response boundaries.

## Context

The assessment provides a buggy Express + TypeScript handler. Defect classes
(confirmed with the user):

- a. SQL injection via string concatenation; `status` is only assumed to be a
  string (`as string`) — it can be empty, an object, an array, anything.
- b. Missing `await` on `pool.query` (the endpoint serializes a Promise, not
  rows); the query can also reject — there is no try/catch.
- c. No `merchant_id` filter — silent cross-tenant data leak. User requires:
  all fetching behind a repository that cannot be called without merchantId,
  and merchantId carried in the JWT.
- d. The DB response is not validated — malformed rows must not reach clients.

The reviewer explicitly requested: first commit = the original buggy snippet,
fix on top (visible incremental history). The auth + repository + validation
foundation built here is reused by the Part 2 cancellation flow.

Nothing exists in the repo yet; there is no behavior to break.

## Approach

Eight small tasks, one at a time: snapshot commit → tooling scaffold → local
Postgres + server skeleton → containerization (one-command isolated startup,
D014) → JWT auth middleware → scope-enforcing repository → fixed route → bug
documentation. Each task gets its own commit and review gate.

Rejected alternatives:

- Minimal in-place patch of the snippet — leaves no reusable scoping layer;
  the user explicitly requires the repository + JWT foundation.
- Hosted Supabase — local Docker Postgres is allowed, reproducible, and free.

## Decisions (user-approved 2026-12-02, logged D001–D004)

- Subscriber-scoped signed JWT, merchantId embedded, optional subscriberId
  claim now (future headroom for Part 2) → D001
- One change per Part; one task at a time → D002
- Repository layer requires merchantId (type + runtime guard) → D003
- Validate input and DB output; fail closed → D004

## Decisions (proposed — logged on approval)

- Libraries: `jose` (JWT verify/sign), `zod` (boundary validation), `pg`
  (driver), Biome (lint + format, one dependency), Vitest + supertest (tests),
  tsx (dev runner). Alternative considered: jsonwebtoken + express-validator;
  jose/zod are typed, maintained, and cover both boundaries with one tool each.
- Local Postgres 16 via docker-compose; `db/init.sql` creates the orders table
  with the provided columns — documented assumption, replaced by real
  migrations in Part 2.
- Status allowlist: `pending | paid | refunded | cancelled` — documented
  assumption (the assessment gives no enum).
- Missing/invalid status → 400; DB error or malformed row → generic 500,
  details logged server-side only.

## Notes

- Design discussion 2026-12-02 (logged D009–D014): aggregates (Subscription root, CancellationAttempt separate), per-merchant offer catalog in DB with minimal schema, CQRS-lite reads (first-implementation simplification, must be commented in code), folder structure src/{routes,middleware,services,domain,repositories}, XState v5 shared lifecycle machine (Part 2), one-command isolated startup via docker compose (mise rejected). Glossary: CONTEXT.md.
- Everything committed is in English. No assessment-brief text, private
  paths, personal data, or secrets in the repo. `.env.example` carries
  placeholders only.
- Gates: typecheck, lint, unit tests, build. Playwright arrives with the
  Part 2 UI.
- The assessment requires ≥8 incremental commits overall; Part 1 produces ~8.
- The snapshot commit intentionally contains broken code; gates apply from
  task 2 onward (the snippet type-checks once `src/db.ts` exists).

## Annotations

Self-check A1–A6 (agent, 2026-12-02):

- A1: all tasks have objectively checkable done-states (git evidence, gate
  commands, test names). No unmeasurable tasks found.
- A2: dependency order verified — task 7 depends on 5 and 6; both listed
  earlier. No forward references.
- A3: tasks 5–7 have explicit test plans; tasks 1–4 are verified by git
  evidence / gates / docker smoke; task 8 (docs) by review + clean-clone smoke.
  Declared in Testing Strategy.
- A4: acceptance criteria are behavioral (status codes, scoping, parameter
  binding), not "works well".
- A5: no ADRs exist yet; approach matches active rows D001–D004. No conflict.
- A6: behavior tasks 5–7 map 1:1 to delta requirements. Tasks 1–4 (snapshot,
  scaffold, containerization) and 8 (deliverable docs) carry no behavior
  requirement — they are assessment-mandated artifacts supporting the two
  capabilities; flagged here for the reviewer rather than silently excluded.
