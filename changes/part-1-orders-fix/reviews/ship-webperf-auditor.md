# Ship review — web-performance audit: complete change `part-1-orders-fix`

reviewed: `d78eb51..39b50d0` (final tree) | reviewedBy: web-performance-auditor (ship) |
decisionLog: D001–D016 checked, load-bearing D003, D004, D007, D011, D014, D016 | window:
2026-12-02 11:48Z–11:55Z | recheckCondition: the shipped tree gains any UI, document,
bundle or client-side script (Part 2) / a CWV measurand or perf budget lands in
`specs/` or `docs/decision-log.md` / a pagination, LIMIT or ORDER BY rule lands in the
orders-api delta spec / `src/db.ts` gains a pool size, timeout or instrumentation setting
/ a new query or per-request I/O is added to the orders path.

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `tasks.md` (all tasks, the task 7
Evidence line, carries and deferrals), the three delta specs
(`specs/orders-api/`, `specs/tenant-auth/`, `specs/health/`), `docs/decision-log.md`
(D001–D016), `README.md` (Key Decision 3 and Assumptions), `BUGS.md`, `.gitignore`.
Judged the final tree at `39b50d0` (19 commits from `d78eb51`), not an intermediate
commit.

Read-only facts, established by inspection and by probes against the live stack. The
stack was already running (db + api both healthy) and was left as found: no rebuild, no
restart, no `up`/`down`, no writes. Tokens were minted inside the running container and
expire in minutes; nothing was persisted.

- `git ls-files` holds 59 files, 0 of them `*.tsx|*.jsx|*.css|*.scss|*.html|*.vue|*.svelte`.
  No `public/`, `web/`, `client/` or `frontend/` path exists. `package.json` has no
  react, react-dom, @xstate/react or Playwright dependency; `tsconfig.json` has no
  `jsx` setting.
- `src/app.ts` mounts only `express.json()`, `GET /healthz`, the `/v1` router and the
  error handler. No `express.static`, no template engine, no server-rendered document,
  no bundle, no client script is served anywhere in the tree.
- The running `api` image carries the final source behaviour: `dist/src/app.js` contains
  `encoding.unsupported`, `request aborted` and the middleware-4xx status fallback;
  `dist/src/routes/orders.js` contains the `headersSent` guard and both log paths;
  `dist/src/repositories/orders.js` contains `Object.hasOwn` and `merchant_id = $1`;
  `dist/src/validation.js` contains `.int()`. The only commits after the image build are
  documentation-only (`BUGS.md`, `README.md`, `tasks.md`, `docs/`).
- Live answers match the delta specs: `/healthz` → 200 without a token; `/v1/orders`
  without a token → 401; injection payload → 400; `m-2` token → `o-3` only.
- `tests/` holds 50 `it(` cases (README claims 50). Counted by grep; the suite was not
  re-run (read-only mandate).
- No decision-log row names a performance measurand, a budget or a latency target. The
  delta specs contain no latency, throughput or cache requirement.

## Checks

| ID | Subject | Criterion | Requirement | State |
|----|---------|-----------|-------------|-------|
| W1 | applicability | does the final tree ship any UI, document, bundle or client script | required: decide from the tree, not from intent | evaluated — no UI: 0 UI files tracked, no static middleware, no document or bundle served, no client framework or browser tooling installed; React and every rendered surface arrive in Part 2 (D013) |
| W2 | measurand | named Core Web Vital (LCP/INP/CLS) for a rendered surface | required when a UI exists | notApplicable — no HTML document, route or rendered surface exists to measure; the only client-visible surface is a JSON body |
| W3 | number as indication | CWV number with tool, device, network, window and delta against a baseline | required when a UI exists | notApplicable — no CWV exists. The request-latency probe recorded instead is a backend artifact, judged as observations O1–O3 below, not as a W row |
| W4 | critical path | no unbounded dependency in the client critical path; lazy-load where the spec requires | required when a UI exists | notApplicable — no client critical path, no lazy-loadable asset, no script waterfall; the server hot path is bounded and recorded in O2 |
| W5 | forced reflow (optional) | no layout-thrash loop in touched UI | optional, UI only | notApplicable — no DOM code in the tracked tree |
| W6 | accessibility | no a11y regression in touched UI | required when a UI exists | notApplicable — no rendered surface, no markup, no interactive control anywhere in the tree |

Verdict: **PASS** for the web-performance rubric. No required row failed or stayed
unrun; W2–W6 are explicit notApplicable rows with stated reasons.

## Backend performance honesty (record-only observations, not W rows)

**O1 — the recorded probe triple is honest: number, conditions, baseline.** The Evidence
line at `tasks.md` (task 7) names the tool ("in-process fetch loop via tsx"), the runtime
path (host Node 26 client → Docker `node:22-alpine` api), the window ("≈ 11:16Z"), n
(200 sequential), the topology (loopback, single client), the data (3-row seed) and p50
0.84 ms / p95 1.36 ms / max 30.91 ms. The baseline claim is honest: it says "an
indication and the baseline itself, not a load test" — no delta, no improvement and no
production attribution is claimed, which is correct for a first measurement of this
route. The max is labelled as a single scheduling outlier that "reviewers" did not
reproduce, which matches the two independent reviewer runs recorded in the repository
(p95 unaffected).

Re-run in this audit, labelled with its own conditions: in-process Node `fetch` client,
Node v26.7.0, loopback `127.0.0.1:3000` to the running `api` container, single client, one
request in flight, 10 warm-up then n=200 sequential, 3-row seed, HS256 token minted for
`m-1`, window 11:50Z. Result: p50 0.89 ms, p95 1.20 ms, mean 0.92 ms, max 2.02 ms,
200 × HTTP 200. Auth-only path (`/v1/orders` without a token): p50 0.45 ms, p95 0.61 ms,
200 × HTTP 401. The recorded magnitude reproduces a third time (p50 within 6 %, p95
within 12 %); the 30.91 ms outlier did not reproduce (max 2.02 ms).

**O2 — the critical path is bounded, and the claim in `README.md` does not overstate
it.** Per request: one `jose.jwtVerify` with `algorithms: ["HS256"]`, key encoded once at
module load; exactly two zod parses (single object parse on `req.query`, one
`z.array(row)` parse linear in the row count); one parameterized `SELECT id, total_cents,
status FROM orders WHERE merchant_id = $1 AND status = $2`, which matches
`orders_merchant_status_idx (merchant_id, status)` in index order; one `res.json`. No
other I/O, no synchronous filesystem access, no per-request module load, no loop over an
unbounded structure other than the result rows. `README.md` Key Decision 3 cites the
whole-request p50/p95 and states explicitly that the zod parse share is not isolated, so
the tradeoff is attributed to the measurement that produced it; `BUGS.md` makes no
performance claim at all. The index statement stays a shape argument (DDL + SQL text, no
`EXPLAIN`), which is consistent with the task-6 report.

**O3 — two limits of the numbers are recorded, and one is recorded only in a review
report.** (a) The listing has no `LIMIT`, no `OFFSET` and no stable `ORDER BY`; this is
recorded as a Part 2 carry in `README.md` Assumptions ("a recorded Part 2 decision, not an
oversight") and in the task 6 carry line, so cost growth with tenant row count is named,
not hidden. (b) The connection pool is the concurrency ceiling: `src/db.ts` sets no
`max`, so `pg`'s default of 10 applies, and the recorded probe is sequential single-client
and therefore says nothing about saturation. This is recorded in
`reviews/task-7-webperf-auditor.md` (O4) but not in `README.md` or the decision log; no
committed claim is contradicted by that, so it is a documentation gap, not a false
statement. Reopen condition: either a concurrency requirement lands, or a backend
performance section is added to the shipped docs — then the pool ceiling and the missing
`LIMIT` must move from the review report into it.

**O4 — the liveness probe is off the data path.** `GET /healthz` returns a constant
object, touches no database, no auth and no filesystem (D016), so the compose healthcheck
adds no per-request DB load and cannot mask or inflate the measured route cost. Verified
live: 200 without a token.

## Decision-log rows checked

D001–D016 read in `docs/decision-log.md`. Load-bearing for this rubric: D003 (scope
required by type and runtime guard — the scope is the leading index column), D004 (both
boundaries zod-validated — accounts for exactly the two parses in O2), D007 (status
allowlist — bounds the request parse to four values), D011 (CQRS-lite read path, route →
repository directly — admits no extra layer on the hot path), D014 (one-command
containerized startup — the artifact the probe was taken against), D016 (auth-free
`/healthz` — keeps the healthcheck off the data path). D012 is superseded by D015 and
carries no performance consequence. No row states a perf measurand or budget, so nothing
in the ledger is contradicted by the probe.

## Limits

- No CWV tooling was run and none can be: the final tree serves no UI.
- No load test and no concurrency sweep; the probe is sequential and single-client by
  construction, so it bounds single-request cost only, not saturation.
- No `EXPLAIN (ANALYZE)`: a three-row table would force a sequential scan and the plan
  would say nothing about production; the index claim remains a shape argument.
- The Docker image was not rebuilt and the audited artifact is the running one, which was
  verified to carry the final source markers; the commits after its build are
  documentation-only.
- Gates and the test suite were not re-run (read-only mandate); test counts are greps.
- Root `specs/` does not exist yet in the final tree while `README.md` lists it as
  "merged at converge". Not a performance finding; noted for the documentation gate
  because the same file is the only place the perf tradeoff is claimed.

## Machine-readable rows

```json
{"rows":[
 {"id":"W1","subject":"applicability","criterion":"does the final tree ship any UI, document, bundle or client script","requirement":"decided from the final tree","state":"evaluated","result":"not a UI change: 0 UI files tracked, no static middleware, no document or bundle, no client framework or browser tooling; React and rendering belong to Part 2"},
 {"id":"W2","subject":"measurand","criterion":"named Core Web Vital for a rendered surface","requirement":"named CWV measurand","state":"notApplicable"},
 {"id":"W3","subject":"number as indication","criterion":"CWV tool/device/network/window/delta","requirement":"CWV delta with same tool","state":"notApplicable"},
 {"id":"W4","subject":"critical path","criterion":"no unbounded client dependency, lazy-load per spec","requirement":"bounded client critical path","state":"notApplicable"},
 {"id":"W5","subject":"layout","criterion":"no forced reflow in loops","requirement":"optional","state":"notApplicable"},
 {"id":"W6","subject":"accessibility","criterion":"no a11y regression","requirement":"touched UI only","state":"notApplicable"}
],"verdict":"PASS","decisionLog":["D001","D002","D003","D004","D005","D006","D007","D008","D009","D010","D011","D012","D013","D014","D015","D016"],"loadBearing":["D003","D004","D007","D011","D014","D016"],"observations":["O1: recorded probe triple honest, magnitude reproduced a third time (p50 0.89 ms, p95 1.20 ms, n=200 sequential, 11:50Z)","O2: critical path bounded — one jose verify, two zod parses, one indexed parameterized SELECT, linear row validation; README attributes whole-request latency, not parse cost","O3: no LIMIT recorded as a Part 2 carry in README and tasks.md; pool max 10 recorded only in the task-7 review report","O4: /healthz liveness only, off the data path"]}
```