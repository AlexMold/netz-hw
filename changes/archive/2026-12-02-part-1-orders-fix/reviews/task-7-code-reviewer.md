# Task 7 — code review: fixed GET /v1/orders route (D001/D003/D004/D007/D011, risk high)

reviewed: `09d8c72` (range `be48141..09d8c72`, 5 files, +228/−10) | reviewedBy: code-reviewer |
decisionLog: D001–D014 read; load-bearing D001, D003, D004, D007, D011, D014 |
window: 2026-12-02 11:16Z–11:36Z | recheckCondition: diff changed / the api healthcheck
probe is updated or explicitly dropped / gates re-run / the orders-api spec gains pagination,
ordering, or a repository-level status rule / Part 2 adds a `/healthz` route.

## Method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`
(task 7 text, acceptance, evidence line, checkpoint after tasks 5–7), both delta specs
(`changes/part-1-orders-fix/specs/orders-api/spec.md`, `changes/part-1-orders-fix/specs/tenant-auth/spec.md`),
`CONTEXT.md`, `docs/decision-log.md`, then full files at `09d8c72`: `src/routes/orders.ts`,
`src/validation.ts`, `src/app.ts`, `src/middleware/auth.ts`, `src/repositories/orders.ts`,
`tests/orders-route.test.ts`, `docker-compose.yml`.

Executed evidence (review only, no file edits, no commit):

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0; 15 files checked, no findings |
| `npm test` | exit 0; 5 files, 46 tests pass (14 in `tests/orders-route.test.ts`) |
| `npm run build` | exit 0 |
| `npm test` after `npm run build` | exit 0; 46 tests pass (T1 order-of-operations regression guard holds) |
| grep `from "../db"` in `src/` | 1 match, `src/repositories/orders.ts:1` — no route imports the pool (D003 end-state) |
| grep ` as `, `: any`, `@ts-ignore` in `src/` | only `src/validation.ts:9` `as const`; test-only `@ts-expect-error` in `tests/orders-repo.test.ts` |
| grep `TODO\|FIXME\|XXX\|debugger\|.only(` in the diff | none |
| live `docker compose ps` | db healthy, **api unhealthy** (`FailingStreak` 13) |
| live unauthenticated `GET /v1/orders?status=paid` (the compose probe target) | 401 `{"error":"unauthorized"}` |
| live m-1 token / m-2 token / injection / no token / client `merchantId=m-2` | `o-1` / `o-3` / 400 / 401 / `o-1` — reproduces the tasks.md smoke claim exactly |
| warm-token probe, n=200 sequential, loopback | p50 1.71 ms, p95 2.10 ms, max 12.47 ms — same order as the recorded 0.84 / 1.36 / 30.91 ms; not falsified |

Not touched: git state, compose stack, other reviewers' reports.

## Checks

| ID | Subject | Criterion | Requirement | State |
|----|---------|-----------|-------------|-------|
| C1 | Diff scope | touches nothing outside the spec task and Discovered Tasks | required | evaluated — pass: 5 files. `src/routes/orders.ts`, `src/validation.ts`, `tests/orders-route.test.ts` are the task `Files`; `src/app.ts` is the explicit O3 carry in the task text; `changes/part-1-orders-fix/tasks.md` adds the evidence line only. `Discovered Tasks` empty; no lockfile, no `dist/`, no docs outside the change |
| C2 | Acceptance evidence in code | every acceptance criterion has evidence (file/path) | required | evaluated — pass: injection 400 before any query `tests/orders-route.test.ts:76-83`; missing/empty/array/unknown 400 `:85`, `:93`, `:100`, `:107`; tenant isolation — scope built only from verified claims `src/routes/orders.ts:19-20`, asserted `tests/orders-route.test.ts:53-60`, live-verified; DB rejection → generic 500 with no internals `tests/orders-route.test.ts:120-129`; malformed row (wrong type, unknown status, empty id) → 500 `:131`, `:143`, `:154`; no string interpolation — parameterized query `src/repositories/orders.ts:26-29`; empty result 200 `{orders: []}` `:44-51`; D011 comment `src/routes/orders.ts:9-10`; O3 guard `src/app.ts:11-14`; gates re-run green above |
| C3 | Trust-boundary typing | no type escapes (`any`, casts) at trust boundaries | required | evaluated — pass: `req.query` enters `statusQuerySchema.safeParse` (`src/routes/orders.ts:12`) as parsed input, not `as string`; scope comes from typed `getAuth` (`src/middleware/auth.ts:65`); rows stay `unknown[]` from the repository and leave only through `orderRowsSchema.safeParse` (`:21`); the single `as const` at `src/validation.ts:9` is a literal-type annotation |
| C4 | New failure paths | handled, or explicitly rethrown with a comment | required | evaluated — pass: three new paths, all fail closed before a second write — validation 400 `:13-16`, row-shape 500 `:22-30`, DB/`getAuth` 500 `:32-36`; no swallow without a response. Asymmetry with O3 recorded as O2 |
| C5 | Committed junk | no TODO/FIXME/debug or log breakage | required | evaluated — pass: no markers, no `debugger`, no focused or skipped tests. `console.error` at `src/routes/orders.ts:24`, `:34` and `src/app.ts:22` is deliberate server-side-only diagnostics required by D007; the row validator logs `path` + `code` only, never values |
| C6 | Duplication and size | no copy-paste > 30 lines, no new function > 200 lines without a reason | optional | evaluated — pass: handler body 26 lines (`src/routes/orders.ts:11-37`); the 14 route tests share a 3-line arrange block each, which is a fixture pattern, not a duplicated 30-line block |
| C7 | Naming | naming does not lie | optional | evaluated — pass: `statusQuerySchema` / `orderRowSchema` / `orderRowsSchema` name their boundaries; `scope` is the auth context and structurally satisfies `MerchantScope`; `listOrders` claim matches the parameterized, scoped query |
| C8 | Decision-log consistency | nothing in the diff contradicts an active row | required | **evaluated — failed**: D014. See F1. D001/D003/D004/D007/D011 all consistent: scope from claims only (`src/routes/orders.ts:18-19`), no raw pool outside the repository, both boundaries validated, 400/500 contract with allowlist from `src/validation.ts:4-9`, D011 comment present. Minor D012 deviation recorded as O1 |

## Findings

### F1 — required, C8: this commit turns the api healthcheck red on every start (D014)

Evidence:

- `docker-compose.yml` probes `wget -qO- http://127.0.0.1:3000/v1/orders?status=paid` with no
  `Authorization` header. Live result: 401 `{"error":"unauthorized"}`.
- The same commit adds `requireAuth` to that route (`src/routes/orders.ts:11`). Before `09d8c72`
  the handler answered 200, so the probe passed.
- Live `docker compose ps`: api `Up (unhealthy)`, `FailingStreak` 13, image created 11:15:28Z —
  immediately before this commit. `wget` exits non-zero on 401, so the container never becomes
  healthy again.

Consequence:

- D014 states one-command startup with healthchecks and `docker compose up --build` as the
  reviewer path. A reviewer now sees a red service on the documented path.
- `docker compose up --wait` exits non-zero. The checkpoint after tasks 5–7 ("end-to-end against
  Docker Postgres") reports unhealthy even though the API serves correctly.
- Part 2 web service cannot use `depends_on: api: service_healthy`.
- The regression is not recorded in `tasks.md` and `Discovered Tasks` is empty, so it is neither
  fixed nor accepted.

Minimal fixes, cheapest first:

1. Add an unauthenticated `GET /healthz` (200, no DB) and point the probe at it. It also retires the
   "provisional probe" comment and gives Part 2 a stable probe.
2. Drop the api healthcheck and state why in `tasks.md`.
   Do not probe an auth-guarded data route: any probe without a token is a false alarm by design.

Note: the live smoke and the warm-token numbers in `tasks.md` are genuine — I reproduced both from
the same running container. Only the health report is red.

### O1 — optional, C8: `src/validation.ts` sits outside the D012 folder enumeration

D012 lists `src/{routes,middleware,services,domain,repositories}` + `db.ts`. The file is approved by
the task text and the delta spec, and the row's intent (dependency direction inward, no
express/pg in domain) is not violated — `src/validation.ts` imports only `zod`. Record only: amend
D012 with the root modules (`app.ts`, `server.ts`, `db.ts`, `validation.ts`) or move the schemas
under the boundary it serves. No code change needed for this assessment.

### O2 — optional, C4: the route catch has no `headersSent` guard

`src/app.ts:11-14` gained the O3 guard in this same commit, but `src/routes/orders.ts:32-36` does not
check `res.headersSent`. If `res.json` throws after headers are out (client abort mid-write), the
catch attempts `res.status(500).json(...)`, which raises `ERR_HTTP_HEADERS_SENT`; that error reaches
the app handler, which now delegates via `next(err)`, and Express's default handler closes the
connection. No data is exposed and the path needs a mid-response failure, so this is record-only.

### O3 — optional, C2: three of the five invalid-input tests do not assert "no query runs"

The spec scenario for request validation says the response is 400 "and no query runs". `:82` and
`:90` assert `listOrdersMock` was not called; the empty, array, and unknown-status tests
(`:93`, `:100`, `:107`) assert the status only. Mutation risk is low because all five cases share one
`safeParse` gate, but a one-line `expect(listOrdersMock).not.toHaveBeenCalled()` per case would pin
the scenario as written.

## Verdict

**BLOCK** — one required row failed (C8 → F1). The route, validation, and error contract are correct
and the four defect classes are proven fixed in code, in tests, and live. The commit nevertheless
leaves the documented one-command reviewer path reporting a sick service, and the regression is
neither fixed nor accepted in the change.

Recommended next pass: fix F1 (three-line compose/route change), then a targeted recheck of C8 only,
with `docker compose ps` healthy and an unauthenticated probe returning 200 as evidence. O1–O3 are
record-only and need no gate.

## Decision-log rows checked

D001, D002, D003, D004, D005, D006, D007, D008, D009, D010, D011, D012, D013, D014. Load-bearing:
D001 (scope from claims), D003 (no scope-less path), D004 (both boundaries), D007 (400/500 contract,
allowlist), D011 (reads bypass the service with a comment), D014 (healthcheck on the one-command path).