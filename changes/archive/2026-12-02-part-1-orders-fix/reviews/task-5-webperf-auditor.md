# Task 5 — web-performance audit: JWT auth middleware (D001)

reviewed: `73c3aea` (range `8a93526..73c3aea`) | reviewedBy: web-performance-auditor |
decisionLog: D001–D014 checked, load-bearing D001, D005, D014 | window: 2026-12-02
10:45Z–10:52Z | recheckCondition: diff changed / auth mounted on a served route /
a measure point or budget is added to PERF.md.

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`
(task 5, its carry lines O1/O2/O4 and task 2 carry F2), both delta specs
(`specs/tenant-auth/spec.md`, `specs/orders-api/spec.md`), `docs/decision-log.md`
(D001–D014). No living `specs/` exists yet. The proposal states that Core Web Vitals
measurement (PERF.md) is a Part 2/5 deliverable, so this review cannot treat a
missing PERF.md as a failure.

Facts established by inspection, not by assumption:

- The diff touches `src/middleware/auth.ts` (new), `src/scripts/mint-token.ts` (new),
  `tests/auth.test.ts`, `tests/bootstrap.test.ts`, `tests/app.test.ts`, and three
  `package.json` script lines. No other file.
- The tracked tree contains 0 `.tsx`, `.jsx`, `.css` and `.html` files. No `public/`,
  `web/`, `client/` or `frontend/` directory exists. React arrives in Part 2.
- `src/middleware/auth.ts` is imported only by `tests/auth.test.ts` and
  `tests/bootstrap.test.ts`. No route mounts `requireAuth` at `73c3aea` (mounting is
  task 7). The latency effect on any served endpoint in this commit is zero.
- No decision-log row names a performance measurand or a performance budget.

## Checks

| ID | Subject | Criterion | Requirement | State |
|----|---------|-----------|-------------|-------|
| W1 | applicability | is this a UI change | backend only: 0 UI files tracked, no route serves HTML or JS, auth not mounted yet | evaluated — not a UI change |
| W2 | measurand | LCP/INP/CLS on the changed route | no changed route serves a document or a bundle; nothing to name a CWV for | notApplicable |
| W3 | number = indication | tool, device, network, window, delta vs baseline | no UI metric exists; CWV run is a Part 2/5 deliverable per the proposal | notApplicable |
| W4 | critical path | no unbounded dependency, lazy-load where the spec requires | no client critical path in the diff; server import graph grows by one module (jose, 11.2 ms at boot) | notApplicable |
| W5 | forced reflow (optional) | no layout thrash in touched UI | touched files contain no DOM code | notApplicable |
| W6 | accessibility | no a11y regression in touched UI | no rendered surface in the diff | notApplicable |

Verdict: **PASS**. No required row failed or stayed unrun.

## Observations (record-only, do not change the verdict)

These are backend notes. They map to no W row, so they are not findings.

**O1 — per-request crypto cost is small and now known.** Measurand: wall time of one
`jwtVerify` call with HS256, 48-byte secret, 1 h expiry, payload of one or two string
claims. Tool: inline Node script against the installed `jose` 6.2.19, `process.hrtime.bigint`,
20 000 iterations after 2 000 warm-up iterations, single process. Result: 16.7 µs per
verify. Ratio: at 1 000 requests per second the verify step uses about 1.7% of one core.
No baseline exists, because the middleware did not exist before. Limit: measured on host
Node v26.7.0, not on the container image (Node 22). The order of magnitude holds; the exact
value does not transfer.

**O2 — key handling has no per-request cost, and one trade-off.** `auth.ts` encodes the
secret once at module load (`TextEncoder().encode`, 0.17 µs). The verify loop does not
re-derive the key, so cost per request is the HMAC only. Trade-off: the key is fixed for
the process life and carries no `kid`, so secret rotation needs a restart and there is no
JWKS path. That is the accepted shape of D001. It belongs in `SECURITY.md`, not in PERF.

**O3 — startup path is bounded.** `jose` first import costs 11.2 ms, once per process boot.
The `JWT_SECRET` guard throws at import, so a missing secret stops the process at boot, not
on the first request. The api healthcheck (D014) covers this boot cost.

**O4 — the number above is a forecast, not a regression.** No endpoint calls `requireAuth`
in this commit. O1 becomes a measured property of `GET /v1/orders` only when task 7 mounts
the middleware.

**O5 — optional, for task 7.** A cheap guard against drift: one warm-token run of
`autocannon` or `ab` against the mounted route, p95 reported with tool, concurrency and
machine named. Not required by this change. Reopen condition: task 7 diff, or a reviewer
question about request latency.

## Limits

No CWV tooling was run: there is no UI to measure. No load generator was run against a
served route: the middleware is not mounted. The crypto measurement is one machine, one
process, one secret length, host Node, not the container.

## Machine-readable rows

```json
{"rows":[
 {"id":"W1","subject":"applicability","criterion":"is this a UI change","requirement":"backend only, no UI files, auth not mounted","state":"evaluated","result":"not a UI change"},
 {"id":"W2","subject":"measurand","criterion":"LCP/INP/CLS for changed route","requirement":"named CWV measurand","state":"notApplicable"},
 {"id":"W3","subject":"number as indication","criterion":"tool/device/network/window/delta","requirement":"measured delta with same tool","state":"notApplicable"},
 {"id":"W4","subject":"critical path","criterion":"no unbounded dependency, lazy-load per spec","requirement":"bounded critical path","state":"notApplicable"},
 {"id":"W5","subject":"layout","criterion":"no forced reflow in loops","requirement":"optional","state":"notApplicable"},
 {"id":"W6","subject":"accessibility","criterion":"no a11y regression","requirement":"touched UI only","state":"notApplicable"}
],"verdict":"PASS","decisionLog":["D001","D002","D003","D004","D005","D006","D007","D008","D009","D010","D011","D012","D013","D014"],"loadBearing":["D001","D005","D014"]}
```