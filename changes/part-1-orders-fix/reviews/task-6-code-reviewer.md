# Task 6 — code review: scope-enforcing orders repository (D003, risk high)

reviewed: `a3ef176` (range `97386e7..a3ef176`, 2 files, +97/−0) | reviewedBy: code-reviewer |
decisionLog: D001–D014 read; load-bearing D003, D004, D005, D011, D012 | window: 2026-12-02
11:08Z–11:12Z | recheckCondition: diff changed / gates re-run / task 7 wires the repository into
the route (the D003 end-state check and the D011 comment move there) / the orders-api spec gains
a pagination, ordering or repository-level status rule.

## Method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`
(task 6, its acceptance and verify line, task 7 dependencies), both delta specs
(`changes/part-1-orders-fix/specs/orders-api/spec.md`, `changes/part-1-orders-fix/specs/tenant-auth/spec.md`),
`CONTEXT.md`, `docs/decision-log.md`, then the full tree at `a3ef176`: the two new files,
`src/db.ts`, `src/middleware/auth.ts`, the untouched snapshot `src/routes/orders.ts`,
`db/init.sql`, `tests/setup.ts`, `vitest.config.mts`, `tsconfig.json`, `package.json`.

Executed evidence (review only, no file edits, no commit):

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 — also proves both `@ts-expect-error` directives are load-bearing (an unused one is TS2578, an error) |
| `npm run lint` | exit 0; 1 `useTemplate` info on `src/routes/orders.ts:11` (accepted buggy snapshot, task 7) |
| `npx vitest run tests/orders-repo.test.ts --reporter=verbose` | exit 0; 7/7 tests pass |
| `npm test` | exit 0; 4 files, 30 tests pass |
| `npm run build` | exit 0 (emits `dist/`, gitignored) |
| `git diff --stat 97386e7..a3ef176` | exactly `src/repositories/orders.ts`, `tests/orders-repo.test.ts` |
| grep `TODO\|FIXME\|XXX\|HACK\|console.\|debugger\|.only(\|.skip(` in both new files | none |
| grep `\bas\s+…\|: any\|@ts-ignore\|@ts-nocheck` in both new files | none in `src`; test-only matches are the word "as" inside test titles |
| column cross-check `src/repositories/orders.ts:23` vs `db/init.sql` | `id`, `merchant_id`, `total_cents`, `status` all exist with the assumed types |

Not touched: compose stack, git state, other reviewers' untracked report.

## Checks

| ID | Subject | Criterion | Requirement | State |
|----|---------|-----------|-------------|-------|
| C1 | Diff scope | touches nothing outside the spec task and Discovered Tasks | required | evaluated — pass: 2 files, both listed in task 6 `Files`; `Discovered Tasks` empty and unused; no docs, checkbox, lockfile or `dist/` in the commit |
| C2 | Acceptance evidence in code | every acceptance criterion has evidence (file/path) | required | evaluated — pass: AC1 parameter binding — single query `src/repositories/orders.ts:22-25` (`$1`/`$2`, values array), asserted as exact SQL text plus values at `tests/orders-repo.test.ts:22`, injection payload bound as value `:32`, trim before binding `:40`; AC2 type level — required member `merchantId` at `src/repositories/orders.ts:5-7`, `:13`, `@ts-expect-error` at `tests/orders-repo.test.ts:58` (load-bearing per typecheck exit 0), `:65`; AC2 runtime — guard `src/repositories/orders.ts:16-20` throws before `pool.query`, asserted by `tests/orders-repo.test.ts:43-55`, `:60`, `:67` each with `queryMock` not called |
| C3 | Trust-boundary typing | no type escapes (`any`, casts) at trust boundaries | required | evaluated — pass: guard narrows with `typeof scope?.merchantId === "string"` and `trim()`, no cast in `src`; `unknown[]` (`:15`, `:26`) is a declared widening of pg's `any[]`, not an escape, and it forces the caller to validate (D004); `status` enters only as a bound parameter |
| C4 | New failure paths | handled, or explicitly rethrown with a comment | required | evaluated — pass: the only new failure path in `src` is the scope guard `:18-20`; it fires before any I/O and is exercised by four tests. The awaited `pool.query` rejection is deliberately not caught here: the delta spec puts the 500 mapping on the handler (task 7), and a catch inside the repository would hide the failure class from the route. Nothing is swallowed. Missing intent comment recorded as R1 |
| C5 | Committed junk | no TODO/FIXME/debug or log breakage | required | evaluated — pass: no markers, no `console.*`, no focused/skipped tests in either new file; no build output, secrets or local artifacts in the commit; the known lint info sits in the untouched snapshot `src/routes/orders.ts:11` |
| C6 | Duplication and size | no copy-paste > 30 lines, no new function > 200 lines without a reason | optional | evaluated — pass: `listOrders` is 12 lines (`:12-27`); the repeated SQL literal in the test is the assertion target, not duplicated logic; the four rejection tests share 4 lines each |
| C7 | Naming | naming does not lie | optional | evaluated — pass: `listOrders` / `MerchantScope` name what they do; the `unknown[]` return is stated and commented (`:9-11`), so it claims nothing about row shape; the guard message names the offending parameter |
| C8 | Decision-log consistency | nothing in the diff contradicts an active row | required | evaluated — pass: D003 (`:5-7`, `:12-20` — the module has no scope-less path), D004 (`:9-11` rows stay unvalidated by design, no cast; request-validation ownership stays with the route per spec), D005 (no new dependency; `pg` reached through `src/db.ts`), D011 (read path is route→repository with no service; the mandated simplification comment belongs at the bypass site, i.e. task 7 — recorded as R2), D012 (`src/repositories/` placement, no express import in the module), D006/D007 (SQL columns and status allowlist consistent with `db/init.sql`, unchanged) |
| O1 | Optional finding | test cannot distinguish guard from null dereference | optional | evaluated — DEGRADE (record only) |

## Findings

### O1 — the null-scope test passes for the wrong reason (`tests/orders-repo.test.ts:64-69`)

Line 67 asserts `rejects.toThrow("merchantId")`. The guard also throws a message containing
`merchantId` (`src/repositories/orders.ts:19`). A null dereference would produce
`Cannot read properties of null (reading 'merchantId')`, which contains the same substring, so the
assertion passes for either implementation. Consequence: mutating the optional chain
`scope?.merchantId` to `scope.merchantId` survives this test.

Why this is not a blocker: both implementations fail closed, run no query (`:68` still holds), and
return the same observable outcome to the caller. The task acceptance criterion ("calling without
merchantId is a type error and the runtime guard throws") is about the missing-member call, and that
branch is pinned non-vacuously at `:57-62` — for `{}` the only possible error is the guard, and the
query assertion rules out a fall-through. The `{}` and empty/whitespace branches are also
non-vacuous: removing the guard makes `queryMock` fire and both assertions fail.

Record only. If a mutation probe is run on this file, expect the null branch to stay green; tighten
to the exact guard message, or assert the thrown value is not a `TypeError`, if the branch is meant
to pin the guard.

## Record-only observations (do not change the verdict)

- **R1 — propagation intent is not commented.** `src/repositories/orders.ts:22` awaits the query and
  lets the rejection escape with no note. Correct shape (a catch here would erase the error class),
  but the task-7 route must own the generic 500 and the server-side log, per the delta spec's
  "failure handling" requirement and D007. Recheck at task 7.
- **R2 — the D011 comment is still owed.** D011 requires a code comment where reads bypass the
  service layer. The bypass site is the route (task 7), not this module. If task 7 lands without it,
  D011 is contradicted by the code.
- **R3 — the scope-less path still exists elsewhere in the tree.** `src/db.ts` exports the raw `pool`
  and `src/routes/orders.ts:3` still imports it (accepted buggy snapshot, task 1; task 7 rewrites
  it). This diff adds no scope-less path, and D003's end-state check is therefore a task-7 recheck:
  after the rewrite, no module outside `src/repositories/` should import `pool`. Consider narrowing
  the `src/db.ts` export if a scope-less consumer ever reappears.
- **R4 — the module is not on a served path yet.** Grep shows `src/repositories/orders.ts` is
  imported by `tests/orders-repo.test.ts` only, so every claim above is module-level. No request
  reaches it, so no cross-tenant leak can be observed or ruled out at this commit.

## Limits

- Review only: no file was edited, so no mutation was executed. Non-vacuousness of the type-level
  proof rests on `tsc` exit 0 (unused `@ts-expect-error` is an error) and of the guard tests on the
  assertions cited above; O1 is argued from message text, not from a mutant run.
- No Postgres was contacted: the pool is mocked, so the column names were verified by reading
  `db/init.sql`, not by executing the query. The first real execution is task 7's end-to-end against
  the compose stack.
- No subagent or second reviewer was spawned. A test-engineer pass (mutation probes on the rejection
  branches, and a check that the route in task 7 maps a repository rejection to a generic 500) is a
  reasonable next pass; it is not required to accept task 6.

## Verdict

**DEGRADE** — all required rows (C1–C5, C8) pass with code evidence and green gates. One optional
finding (O1) and four record-only observations (R1–R4); no blocker, no change requested in this
commit.

Decision-log rows checked: D001, D002, D003, D004, D005, D006, D007, D008, D009, D010, D011, D012,
D013, D014.

## Machine-readable rows

```json
{"rows":[
 {"id":"C1","subject":"diff scope","criterion":"nothing outside the spec task and Discovered Tasks","requirement":"required","state":"evaluated","result":"pass"},
 {"id":"C2","subject":"acceptance evidence","criterion":"every acceptance criterion has a file/path","requirement":"required","state":"evaluated","result":"pass"},
 {"id":"C3","subject":"trust-boundary typing","criterion":"no any/casts at trust boundaries","requirement":"required","state":"evaluated","result":"pass"},
 {"id":"C4","subject":"new failure paths","criterion":"handled or rethrown with a comment","requirement":"required","state":"evaluated","result":"pass"},
 {"id":"C5","subject":"committed junk","criterion":"no TODO/FIXME/debug or log breakage","requirement":"required","state":"evaluated","result":"pass"},
 {"id":"C6","subject":"duplication and size","criterion":"no copy-paste > 30 lines, no > 200-line function","requirement":"optional","state":"evaluated","result":"pass"},
 {"id":"C7","subject":"naming","criterion":"naming does not lie","requirement":"optional","state":"evaluated","result":"pass"},
 {"id":"C8","subject":"decision-log consistency","criterion":"no active row contradicted","requirement":"required","state":"evaluated","result":"pass"},
 {"id":"O1","subject":"null-scope test strength","criterion":"test distinguishes guard from null dereference","requirement":"optional","state":"evaluated","result":"finding"},
 {"id":"R1","subject":"propagation comment","criterion":"documented or deferred","requirement":"optional","state":"evaluated","result":"record only"},
 {"id":"R2","subject":"D011 comment","criterion":"comment at the bypass site","requirement":"optional","state":"evaluated","result":"deferred to task 7"},
 {"id":"R3","subject":"scope-less path","criterion":"no pool consumer outside the repository","requirement":"optional","state":"evaluated","result":"deferred to task 7"},
 {"id":"R4","subject":"served path","criterion":"module reachable by a request","requirement":"optional","state":"evaluated","result":"not reached yet"}
],"verdict":"DEGRADE","decisionLog":["D001","D002","D003","D004","D005","D006","D007","D008","D009","D010","D011","D012","D013","D014"],"loadBearing":["D003","D004","D005","D011","D012"]}
```