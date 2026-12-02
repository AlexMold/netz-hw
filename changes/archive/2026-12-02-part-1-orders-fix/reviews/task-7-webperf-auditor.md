# Task 7 — web-performance audit: fixed GET /v1/orders route

reviewed: `09d8c72` (range `be48141..09d8c72`) | reviewedBy: web-performance-auditor |
decisionLog: D001–D014 checked, load-bearing D004, D007, D011, D014 | window: 2026-12-02
11:16Z–11:20Z | recheckCondition: diff changed / this route gains a UI or a served bundle
(Part 2) / a pagination, LIMIT or ORDER BY rule lands in the orders-api delta spec / a
measure point or budget is added to PERF.md / the compose api healthcheck probe changes.

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`
(task 7, its acceptance line, its Evidence line, and the perf carry from the task-5
report), both delta specs (`changes/part-1-orders-fix/specs/orders-api/spec.md`,
`changes/part-1-orders-fix/specs/tenant-auth/spec.md`), `docs/decision-log.md`
(D001–D014). No living `specs/` exists yet. The proposal states that Core Web Vitals
and `PERF.md` are Part 2/5 deliverables.

Facts established by inspection and by read-only probes in the reviewed tree and the
live stack. None of them are assumed.

- The diff touches five files: `src/routes/orders.ts` (rewritten), `src/validation.ts`
  (new, 25 lines), `tests/orders-route.test.ts` (new, 163 lines), `src/app.ts`
  (+8/−1, `res.headersSent` guard), `changes/part-1-orders-fix/tasks.md` (Evidence line).
- `git ls-files` matches 0 files for `*.tsx|*.jsx|*.css|*.scss|*.html` and 0 paths under
  `public/ web/ client/ frontend/`. `src/app.ts` mounts only `express.json()` and the
  `/v1` router: no static middleware, no document, no bundle, no template.
- Image `zenith-assessment-api:latest` was built 2026-12-02 11:15:28Z, before the commit
  time 11:16:08Z, and `dist/src/routes/orders.js` in the running container contains the
  row-validation branch. Live answers match the diff: no auth → 401, injection payload →
  400, `m-1` token → `o-1` only, `m-2` token → `o-3` only.
- 14 `it(` cases in `tests/orders-route.test.ts`, 46 across `tests/`. Counted by grep; the
  suite was not re-run in this audit (read-only mandate).
- No decision-log row names a performance measurand or a performance budget.
- The live DB holds three seed rows and `orders_merchant_status_idx` on
  `(merchant_id, status)`.

## Checks

| ID | Subject | Criterion | Requirement | State |
|----|---------|-----------|-------------|-------|
| W1 | applicability | is this a UI change | backend only: 5 files, 0 UI files tracked, no static middleware, no document or bundle served; the only client-visible surface is a JSON body | evaluated — not a UI change |
| W2 | measurand | LCP/INP/CLS for the changed route | no HTML document, bundle or rendered surface is served by this route, so no CWV can be named | notApplicable |
| W3 | number = indication | tool, device, network, window, delta vs baseline | CWV: none exists. The latency probe that this task records instead is judged in O1 | notApplicable |
| W4 | critical path | no unbounded dependency in the client critical path; lazy-load where the spec requires | no client critical path exists. The server hot path is judged in O2 | notApplicable |
| W5 | forced reflow (optional) | no layout thrash in touched UI | touched files hold no DOM code | notApplicable |
| W6 | accessibility | no a11y regression in touched UI | no rendered surface in the diff | notApplicable |

Verdict: **PASS** for the web-performance rubric. No required row failed or stayed
unrun. This PASS does not clear the change: finding F1 below is a live regression that
belongs to another gate.

## Independent probe (own conditions, labelled)

Purpose: check whether the recorded magnitude reproduces. Setup: in-process Node
`http` client (Node v26.7.0, `http.globalAgent` keep-alive on), loopback
`127.0.0.1:3000` to the Docker `api` container built at 11:15:28Z, single client, one
request in flight, 20 warm-up requests then n=200 sequential, 3-row seed, fresh HS256
token minted for `m-1`. Wall clock 11:17Z. Latency is measured in the client process,
so it includes Express, auth, DB round trip, validation and serialization.

| Path exercised | n | Status codes | p50 | p95 | p99 | mean | max |
|---|---|---|---|---|---|---|---|
| `GET /v1/orders?status=paid` (auth + DB + both zod parses) | 200 | 200 ×200 | 0.70 ms | 1.09 ms | 1.77 ms | 0.78 ms | 3.26 ms |
| `GET /v1/orders?status=paid` without Authorization (auth only, no DB) | 200 | 401 ×200 | 0.37 ms | 0.49 ms | 0.54 ms | 0.38 ms | 0.62 ms |
| `GET /v1/orders?status=' OR '1'='1` (auth + request validation reject) | 200 | 400 ×200 | 0.47 ms | 0.62 ms | 1.07 ms | 0.50 ms | 1.24 ms |

Recorded in Evidence: p50 0.84 ms, p95 1.36 ms, max 30.91 ms.

## Observations (record-only unless marked as a finding)

**O1 — the recorded (number, conditions, baseline) triple is honest, with two precision
gaps.** (a) The number reproduces. My independent run gives p50 0.70 ms and p95 1.09 ms
against the same image and endpoint, within 20–45 % of the recorded 0.84 ms and 1.36 ms.
Sub-millisecond figures differ by percent between runs on the same machine, so this is
agreement, not a coincidence. (b) No baseline is claimed and no delta is claimed, which
is correct: this is the first measurement of this route, and the task-6 report already
stated that no prior number existed. (c) The Evidence line names n, the runtime image,
loopback, the 3-row seed, single-client load and the label "an indication, not a load
test". Those conditions are true: the probe is sequential and single-client by
construction, and the seed is three rows. (d) Two conditions are not named: the
measuring tool and the sample window. This matters at sub-millisecond scale, where a
`curl`-per-request loop costs 5–10 ms of process start and would measure the shell, not
the route. The recorded numbers cannot come from such a loop, so they are reproducible
only if the reader guesses the same in-process client. (e) The recorded max of 30.91 ms
did not reproduce (my max 3.26 ms). A single outlier of this size in 200 samples is a
normal GC or container-scheduling event, and the p95 is unaffected, so it is not a
defect. It is also not a tail-latency indication, because n=200 gives about 10 samples
above p95.

**O2 — the server hot path is bounded.** Per request: one `jose.jwtVerify` (HS256 key is
encoded once at module load, not per request), one `zod` object parse on `req.query`, one
pooled parameterized `SELECT` with equality on two columns in index order
(`merchant_id = $1 AND status = $2` versus `orders_merchant_status_idx (merchant_id,
status)`), one `zod` array parse linear in the row count, one `res.json`. No loop over
an unbounded structure other than the result rows, no synchronous I/O, no per-request
module load. The measured split supports this: auth alone costs 0.37 ms p50, and the full
path costs 0.70 ms p50, so DB round trip, both parses and serialization add about 0.33 ms
at one row. Limit: this is an indication from a 3-row table, not a profile.

**O3 — the listing is still unbounded.** No `LIMIT`, no `OFFSET`, no `ORDER BY` in
`src/repositories/orders.ts`. Both cost terms grow with the tenant's order count: rows
held by one pooled connection, and one zod parse per row. This matches task-6
observation O2 and is recorded as a Part 2 carry, and the orders-api delta spec requires
neither pagination nor ordering. Not a task-7 defect. Reopen condition: a pagination or
ordering requirement lands in `specs/orders-api/`, or the Part 2 frontend lists orders.

**O4 — the connection pool is the concurrency ceiling.** `pg` defaults to `max: 10`
(`src/db.ts` sets no other option). Under concurrency the queue grows at the pool, not
in the route. The recorded probe is sequential by design, so it says nothing about
saturation. Recorded as a limit of the number, not as a finding.

**F1 — cross-persona finding, not a W row: the compose healthcheck now fails.**
`docker-compose.yml` probes `http://127.0.0.1:3000/v1/orders?status=paid` without a
token. Before this task the endpoint answered 200 with the buggy payload, and task 4
recorded the api as healthy. After this task the endpoint answers 401 by design, so the
container reports `unhealthy` on the one-command reviewer path (D014). Verified live at
11:18Z: `health=unhealthy`, failing streak 17, restart count 0, and the probe inside the
container returns `HTTP/1.1 401 Unauthorized`. There is no restart loop, because no
service waits on the api health condition. This sits outside the web-performance rubric
(no UI, no CWV), so it does not change this verdict. It needs an owner in the
code-reviewer or ops gate: either a `GET /healthz` that needs no auth (already hinted in
the compose comment) or a healthcheck that carries a token.

## Limits

- No CWV tooling was run: no UI exists in this commit.
- No load test and no concurrency sweep. The probe is sequential and single-client, as
  recorded; it is an indication of single-request cost only.
- No `EXPLAIN (ANALYZE)`: the table holds three rows, so the planner would choose a
  sequential scan and the plan would indicate nothing about production. The index claim
  stays a shape argument, consistent with task 6.
- Gates and the test suite were not re-run (read-only mandate). Test counts are greps.
- The Docker image was not rebuilt. The audited artifact is the image built at 11:15:28Z,
  which predates the commit by 40 s and carries the diff.

## Machine-readable rows

```json
{"rows":[
 {"id":"W1","subject":"applicability","criterion":"is this a UI change","requirement":"backend route, no document or bundle served","state":"evaluated","result":"not a UI change"},
 {"id":"W2","subject":"measurand","criterion":"LCP/INP/CLS for changed route","requirement":"named CWV measurand","state":"notApplicable"},
 {"id":"W3","subject":"number as indication","criterion":"tool/device/network/window/delta","requirement":"CWV delta with same tool","state":"notApplicable"},
 {"id":"W4","subject":"critical path","criterion":"no unbounded dependency, lazy-load per spec","requirement":"bounded client critical path","state":"notApplicable"},
 {"id":"W5","subject":"layout","criterion":"no forced reflow in loops","requirement":"optional","state":"notApplicable"},
 {"id":"W6","subject":"accessibility","criterion":"no a11y regression","requirement":"touched UI only","state":"notApplicable"}
],"verdict":"PASS","decisionLog":["D001","D002","D003","D004","D005","D006","D007","D008","D009","D010","D011","D012","D013","D014"],"loadBearing":["D004","D007","D011","D014"],"crossPersonaFindings":["F1: compose api healthcheck probes an authenticated endpoint and now reports unhealthy"]}
```