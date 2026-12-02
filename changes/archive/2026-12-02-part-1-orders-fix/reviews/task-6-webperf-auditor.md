# Task 6 — web-performance audit: scope-enforcing orders repository (D003)

reviewed: `a3ef176` (range `97386e7..a3ef176`) | reviewedBy: web-performance-auditor |
decisionLog: D001–D014 checked, load-bearing D003, D004, D006, D011 | window: 2026-12-02
11:07Z–11:12Z | recheckCondition: diff changed / this query is reached by a served route
(task 7) / a pagination or ordering rule is added to the orders-api spec / a measure
point or budget is added to PERF.md.

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`
(task 6, its acceptance and verify line, plus the task 7 perf carry), both delta specs
(`changes/part-1-orders-fix/specs/orders-api/spec.md`,
`changes/part-1-orders-fix/specs/tenant-auth/spec.md`), `docs/decision-log.md`
(D001–D014). No living `specs/` exists yet. The proposal states that Core Web Vitals
measurement (PERF.md) is a Part 2/5 deliverable, so this review cannot treat a missing
PERF.md as a failure.

Facts established by inspection in the reviewed tree, not by assumption:

- The diff adds two files only: `src/repositories/orders.ts` (27 lines) and
  `tests/orders-repo.test.ts` (70 lines).
- `git ls-files` matches 0 files for `*.tsx|*.jsx|*.css|*.scss|*.html` and 0 paths under
  `public/ web/ client/ frontend/`. No rendered surface exists; React arrives in Part 2.
- `src/repositories/orders.ts` is imported by `tests/orders-repo.test.ts` only. No route
  imports it at `a3ef176` (task 7 wires it). Its effect on any served response in this
  commit is zero.
- No decision-log row names a performance measurand or a performance budget.
- The changed code contains no DOM API, no timer, and no loop.

## Checks

| ID | Subject | Criterion | Requirement | State |
|----|---------|-----------|-------------|-------|
| W1 | applicability | is this a UI change | backend only: 2 files, 0 UI files tracked, no route reaches the new module, no rendered surface | evaluated — not a UI change |
| W2 | measurand | LCP/INP/CLS on the changed route | no changed route serves a document or a bundle; no CWV to name | notApplicable |
| W3 | number = indication | tool, device, network, window, delta vs baseline | no UI metric exists; CWV run is a Part 2/5 deliverable per the proposal | notApplicable |
| W4 | critical path | no unbounded dependency, lazy-load where the spec requires | no client critical path in the diff; the module adds no new import (reuses `src/db.ts` → `pg`, already loaded since task 3) | notApplicable |
| W5 | forced reflow (optional) | no layout thrash in touched UI | touched files hold no DOM code | notApplicable |
| W6 | accessibility | no a11y regression in touched UI | no rendered surface in the diff | notApplicable |

Verdict: **PASS**. No required row failed or stayed unrun.

## Observations (record-only, do not change the verdict)

These are backend notes. They map to no W row, so they are not findings.

**O1 — the query shape matches the shipping index (optional question Q3).** The single
SELECT filters `merchant_id = $1 AND status = $2` with equality on both columns, in the
same order as `orders_merchant_status_idx ON orders (merchant_id, status)`
(`db/init.sql:11`). Both predicates are index-supported, and the statement has no
`ORDER BY` and no function on the filtered columns, so no sort step and no sequential
scan is forced. The selected `id` and `total_cents` are not in the index, so each match
costs one heap fetch; an index-only scan would need `(merchant_id, status, id,
total_cents)`. Limit: established by reading the DDL and the SQL text. No `EXPLAIN`
was run, because the route does not exist and no dataset beyond three seed rows exists.
The conclusion is a shape argument, not a measured plan.

**O2 — the listing is unbounded, and row order is not defined.** The statement has no
`LIMIT`, no `OFFSET` and no `ORDER BY`. For one merchant with many orders in one status,
the route (task 7) would serialize the whole set, and one pooled connection holds the
full result for the duration (`pg` pool default max 10). Two effects: response size and
memory grow with the tenant's order count, and pagination over unordered rows can repeat
or skip rows between pages. This is not a defect of task 6: the orders-api delta spec
requires neither pagination nor ordering, and the assessment scope is a single listing.
It becomes a real limit in Part 2, where the frontend lists orders and the reviewer asks
about scale. Reopen condition: a pagination or ordering requirement is added to
`specs/orders-api/`, or task 7 is reviewed with a latency probe.

**O3 — row validation cost is linear in the result size.** The repository returns
`unknown[]` and boundary validation runs in the route (D004, task 7). Cost is one schema
parse per row, which is proportionate at assessment scale. Note it only because O2
decides how many rows that loop sees.

**O4 — no measurable delta exists, and none is claimed.** No unit of work was measured
for this commit. The repository is not mounted on a served route, and the mocked pool
means the tests measure the guard, not PostgreSQL. The first honest latency number for
`GET /v1/orders` is task 7's warm-token probe (webperf carry O5 of the task-5 report),
and that number still excludes a real database.

## Limits

No CWV tooling was run: there is no UI to measure. No `EXPLAIN (ANALYZE)` was run: the
query has no served path yet and the seed dataset is three rows, so a plan measurement
would not indicate production behavior. No load generator was run.

## Machine-readable rows

```json
{"rows":[
 {"id":"W1","subject":"applicability","criterion":"is this a UI change","requirement":"backend only, 2 files, no route reaches the module","state":"evaluated","result":"not a UI change"},
 {"id":"W2","subject":"measurand","criterion":"LCP/INP/CLS for changed route","requirement":"named CWV measurand","state":"notApplicable"},
 {"id":"W3","subject":"number as indication","criterion":"tool/device/network/window/delta","requirement":"measured delta with same tool","state":"notApplicable"},
 {"id":"W4","subject":"critical path","criterion":"no unbounded dependency, lazy-load per spec","requirement":"bounded critical path","state":"notApplicable"},
 {"id":"W5","subject":"layout","criterion":"no forced reflow in loops","requirement":"optional","state":"notApplicable"},
 {"id":"W6","subject":"accessibility","criterion":"no a11y regression","requirement":"touched UI only","state":"notApplicable"}
],"verdict":"PASS","decisionLog":["D001","D002","D003","D004","D005","D006","D007","D008","D009","D010","D011","D012","D013","D014"],"loadBearing":["D003","D004","D006","D011"]}
```