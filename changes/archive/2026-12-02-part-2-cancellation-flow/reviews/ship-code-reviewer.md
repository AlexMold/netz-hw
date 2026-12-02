reviewed: 317e944..0ad4e5c | reviewedBy: code-reviewer | decisionLog: D001, D003, D004, D005, D006, D007, D008, D009, D010, D011, D013, D014, D015, D016, D017, D018, D019, D020, D021, D022, D023, D024, D025, D026, D027, D028, D029, D030, D031, D032, D033 (D002 and D012 read as superseded) | window: 2026-12-02 13:38Z–13:47Z | recheckCondition: diff changed / gates re-run / spec amended

## Verdict

**BLOCK** — 1 required finding (C2), 1 optional finding (C7 / DEGRADE).

## Rubric rows

| # | Criterion | Req | State |
|---|---|---|---|
| C1 | diff touches nothing outside the spec tasks and Discovered Tasks | required | evaluated — PASS |
| C2 | every acceptance criterion of every task has evidence in code | required | evaluated — FAIL (F1) |
| C3 | no type escapes (`any`/casts) at trust boundaries | required | evaluated — PASS |
| C4 | new failure paths are handled or explicitly rethrown with a comment | required | evaluated — PASS |
| C5 | no committed junk: TODO/FIXME/debug/log breakage | required | evaluated — PASS |
| C6 | no copy-paste duplicates > 30 lines, no new function > 200 lines without reason | optional | evaluated — PASS |
| C7 | naming does not lie | optional | evaluated — FAIL (F2, DEGRADE) |
| C8 | nothing contradicts an `active` decision-log row | required | evaluated — PASS |

## Findings

### F1 — C2, required, BLOCK: start is not idempotent under concurrency

`POST /v1/subscriptions/:id/cancellation` claims at most one open attempt per
subscription. The code does not enforce that claim.

- `startCancellation` (`src/services/cancellation.ts`) reads the open attempt
  with `getOpenAttempt`, then inserts with `createAttempt`.
- Both statements run outside a transaction, with no row lock.
- `db/migrations/002_expand.sql` defines no partial unique index on open
  attempts. Its only unique key is `(merchant_id, idempotency_key)`.
- Two concurrent requests therefore insert two open attempts with status
  `started`.
- The delta spec states the invariant: "At most one open attempt per
  subscription" (`changes/part-2-cancellation-flow/specs/cancellation-flow/spec.md`).
- The sequential scenario has code evidence and a test ("repeat start returns
  the existing open attempt, no duplicate", `tests/cancellation-service.test.ts`).
  The invariant itself has no code evidence.
- Not reproduced live: the check needs a write to the dev stack. Evidence is
  static.

Effect: an orphaned `started` attempt stays open after another attempt
confirms. A later start returns the orphan, and its offers list reads the
cancelled subscription.

Fix (small): run start in `withTransaction`, call `lockSubscription` first,
then read and insert on the same client. The helpers already exist
(`src/repositories/transaction.ts`, `src/repositories/subscriptions.ts`).
Alternative: add a partial unique index
on `(merchant_id, subscription_id) WHERE status IN ('started','offer_accepted')`.
Add one test that sends two starts through a mocked serialized lock.

### F2 — C7, optional, DEGRADE: stale readiness comment

The comment above `/healthz` in `src/app.ts` says readiness "would need a
scoped DB check — Part 2 decision". `/readyz` exists four lines below and uses
the scope-free probe (`src/repositories/health.ts`, D027). The text contradicts
the code beside it.

## Non-checklist observations

Not part of the eight rows; recorded for the next pass.

- **Cooldown history.** `listAcceptedOutcomes` (`src/repositories/attempts.ts`)
  filters `status = 'offer_accepted'`. A confirm moves the attempt to
  `confirmed`, so its accepted outcome leaves the cooldown history. In this
  build the 90-day cooldown (D019) is also unreachable through the API: a
  second accept on the same attempt returns 409, and start returns the open
  attempt. No shipping path re-accepts, so this is a documented limit, not a
  defect in reachable behavior.
- **Client-side response casts.** `web/src/api.ts` asserts `res.json() as T`
  and `init?.headers as Record<string, string>`. No `any`. The D004 boundaries
  (request edge, DB rows) stay zod-validated server-side, so C3 passes.
- **D022 event list.** D022 names a `START` event. The shared config has no
  `START`; `started` is the initial state. `tasks.md` task 5 records the
  implementation adjustments, the decision log has no row for this deviation.
- **Tree moved during review.** HEAD is now `962be38` (adds D034, Part 6). The
  reviewed range stays `317e944..0ad4e5c`; D034 content is outside this review.

## Verification performed

Read-only commands only, no source edits, no commit.

- Gates re-run green: `typecheck` (api + web), `lint` (47 files), `test`
  (138 api + 20 web), `build`, `build:web`.
- Live stack (dev token `m-1`/`s-1`): `/readyz` 200; `GET /v1/subscriptions/sub-1`
  200; foreign `sub-2` 404; no token 401; merchant-only token 403; token
  without `iss`/`aud` 401; 48 h lifetime 401; zero-width `subscriberId` 403.
- `docs/demo/cancellation-flow.mp4`: h264, 1280×720, 8.52 s, 61 004 B. One
  inspected frame shows demo data only.
- README claims spot-checked against the tree: test counts, ports, endpoint
  table, video size and duration, `p50 0.84 ms / p95 1.36 ms` (archive
  `changes/archive/2026-12-02-part-1-orders-fix/tasks.md`), migration evidence
  vs `scripts/live-migration-demo.ts`.
- Diff scanned for absolute paths, local usernames and brief text: none.

## Not run

- Playwright E2E: it resets and mutates the shared demo row.
- Start/accept live: the running stack is in the post-demo state (`sub-1`
  cancelled, discount 20). Both paths were verified by the unit and route
  suites only.
- Lighthouse: conditions and numbers stay as recorded in
  `docs/cwv-measurement.md`.