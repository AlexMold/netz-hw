# Task 7 — targeted recheck of the C8 BLOCK (cycle 1 fix + cycle 2 batch)

reviewed: `5699fb5` (fix range `09d8c72..5699fb5`; commits `6f26aee` Fix C8, `5699fb5`
Fix T6) | reviewedBy: code-reviewer | decisionLog: D001–D016 read; load-bearing D014,
D015, D016 | window: 2026-12-02 11:25Z–11:33Z | cycle: 2/3 |
recheckCondition: the fix diff changes / the api healthcheck probe or its target changes
/ `/healthz` gains data or DB access or moves behind auth / the route error path or its
response contract changes / gates re-run / Part 2 adds readiness.

## Method

Read first: this task's owner report (`changes/part-1-orders-fix/reviews/task-7-code-reviewer.md`),
the `Fix C8 (cycle 1)` and `Fix T6 (cycle 2)` blocks in `changes/part-1-orders-fix/tasks.md`,
the new delta `changes/part-1-orders-fix/specs/health/spec.md`, D015/D016 and the D012
status change in `docs/decision-log.md`, then full files at `5699fb5`: `src/app.ts`,
`src/routes/orders.ts`, `src/validation.ts`, `src/db.ts`, `src/middleware/auth.ts`,
`tests/app.test.ts`, `tests/orders-route.test.ts`, `tests/setup.ts`,
`vitest.config.mts`, `docker-compose.yml`. Review only: no repo file edited except this
report, no commit, no subagents. The shared stack was inspected read-only and left as
found (api and db both up, image built at 11:24:31Z from this diff).

Executed evidence:

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0; 15 files checked, no findings |
| `npm test` | exit 0; 5 files, **48 tests** pass (was 46; +1 healthz, +1 float row) |
| `npm run build` | exit 0 |
| `npm test` after `npm run build` | exit 0; 48 tests pass; `dist/tests` still not collected |
| `docker compose ps` | api **Up (healthy)**, db Up (healthy) |
| `docker inspect zenith-assessment-api-1` | `Health.Status=healthy`, `FailingStreak=0`, `RestartCount=0`; last probes exit 0 with body `{"status":"ok"}` |
| live unauthenticated `GET /healthz` | 200 `{"status":"ok"}` (also on `/healthz/`) |
| live unauthenticated `GET /v1/orders?status=paid` | 401 `{"error":"unauthorized"}` |
| container `dist` inspection | `/healthz` handler present in `dist/src/app.js`; message-only `console.error("orders query failed", err instanceof Error ? err.message : "unknown error")` in `dist/src/routes/orders.js` — the running image carries both fix commits |
| grep `TODO\|FIXME\|XXX\|debugger\|.only(\|@ts-ignore\|: any` over the fix diff | none |
| grep for absolute home paths and local usernames over the fix diff | none |
| `git status --porcelain` | clean; HEAD `5699fb5` |

## Checks

| ID | Subject | Criterion | Requirement | State |
|----|---------|-----------|-------------|-------|
| F1 | Blocker closure (C8): auth-free liveness probe | `docker compose ps` healthy; `/healthz` 200 without a token; `/v1/orders` still 401 without a token | required | evaluated — pass |
| C1 | Diff scope | touches nothing outside the approved fix tasks and the review artifacts | required | evaluated — pass |
| C4 | New failure paths | handled, or explicitly rethrown with a comment | required | evaluated — pass |
| C5 | Committed junk | no TODO/FIXME/debug or log breakage | required | evaluated — pass |
| C8 | Decision-log consistency | nothing in the diff contradicts an active row (D014 satisfied, D012 superseded, D016) | required | evaluated — pass |
| X2 | Cycle-2 claims | float-row test pins `.int()`; spies on both failure paths; message-only driver log; rationale recorded | required | evaluated — pass |
| O1 | Optional finding O1 (D012 folder enumeration) | amended or explained | optional | evaluated — pass |
| O2 | Optional finding O2 (route catch lacks `headersSent` guard) | guarded | optional | evaluated — pass |
| O3 | Optional finding O3 (three 400 tests lack no-query assertion) | asserted | optional | evaluated — pass |

## Blocker closure (detail)

- **F1 / C8 — closed.** `src/app.ts:34-38` registers `GET /healthz` before `express.json()`
  and before the `/v1` router, answering a static `{ status: "ok" }`. The handler has no
  `await`, no repository import on its path, and no request input. `src/db.ts` builds the
  pool at import but opens no connection until a query, so the probe touches no DB.
  `docker-compose.yml:35-41` now probes `/healthz`, and the comment states the rule
  ("never probe an auth-guarded data route"). Live: api healthy, `FailingStreak=0`,
  probe exit 0 with the expected body. The data route is unchanged: 401 without a token,
  live and in `tests/orders-route.test.ts:117-121`. D016 matches the shipped behavior
  row for row, and the new delta spec's two scenarios each have a test.
- **O1 — closed as amended.** D012 status is now `superseded by D015`; D015 adds
  `validation.ts` at the src root with the dependency rule unchanged. Residual below.
- **O2 — closed as code.** `src/routes/orders.ts:36-39` checks `res.headersSent` and
  delegates via `next(err)`; the app handler already delegates on the same condition
  (`src/app.ts:11-14`), so the double-write path is closed at both levels.
- **O3 — closed as tests.** `tests/orders-route.test.ts:98`, `:106`, `:114` now assert
  `listOrdersMock` was not called, so all five invalid-input variants pin "no query runs"
  as the spec scenario states.
- **Cycle 2 claims — verified.** Float row (`:170-180`) asserts 500, the generic body and
  that `12.5` is absent; dropping `.int()` (`src/validation.ts:21`) would answer 200 and
  fail it. `vi.spyOn(console, "error")` in `beforeEach` (`:26`) with `vi.restoreAllMocks()`
  in `afterEach` (`:29`), asserted on both the DB-rejection path (`:133`) and the
  row-validation path (`:146`). The route catch logs a fixed prefix plus `err.message` only,
  with the reason in the comment. The error-handler 500-branch rationale is recorded in the
  `Fix T2` deferred line of `changes/part-1-orders-fix/tasks.md` (closes the earlier
  dangling deferral), and the guard's untested-by-design status in
  `changes/part-1-orders-fix/reviews/task-7-test-engineer.md` (F4).

## Record-only (no finding, no gate)

- **The log sanitization is not pinned by a test.** The spies prove that a log happens,
  not that it carries the message only: reverting to `console.error(err)` would keep all 48
  tests green. The shipped code is correct and the acceptance line for Fix T6 ("removing
  either failure-path log fails a test") is met, so this is a strictness residual, not a
  defect. It also would not fully close the write-path concern: a Postgres type error puts
  the offending value in `err.message` (its `detail`/`query` fields carry the rest). One
  assertion on the spy's arguments would pin the shape when Part 2 adds write paths.
- **D015 still enumerates a subset of the tree.** `src/{routes,middleware,services,domain,
  repositories}` + `db.ts` + `validation.ts` omits `app.ts`, `server.ts` and `scripts/`;
  this predates the fix and the row's intent (dependency direction inward, no express/pg in
  domain) holds. The amend was scoped to the file the review flagged, which is what O1
  asked for.
- **Bookkeeping.** `Fix C8` and `Fix T6` remain unticked and have no `Evidence` line of
  their own; the evidence lives in this report and in the fix commits. Expected to close
  with the tick after this pass, so it is not treated as a gate failure.
- **Health liveness only.** A green probe cannot distinguish a working database from a
  broken one; D016 already records readiness as a Part 2 decision.

## Verdict

**PASS** — every required row is `evaluated` and green, and all three optional findings of
the original report are closed. The blocker is gone on the documented one-command path:
api `healthy` with `FailingStreak=0`, `/healthz` 200 without a token, `/v1/orders` still
401, 48 tests green, gates green in order (typecheck → lint → test → build → test). No new
violation of C1, C4, C5 or C8 over the fix diff. Record-only items above need no gate.

Decision-log rows checked: D001, D002, D003, D004, D005, D006, D007, D008, D009, D010,
D011, D012 (now `superseded by D015`), D013, D014, D015, D016. Load-bearing: D014 (one
command, green healthchecks — restored), D015 (folder enumeration amendment), D016
(auth-free liveness, never probe an auth-guarded route). D001/D003/D004/D007/D011 unchanged
and still consistent with the served code.