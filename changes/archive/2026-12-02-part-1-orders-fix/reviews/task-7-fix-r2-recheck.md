# Task 7 — targeted recheck of the test-engineer BLOCK R2 (cycle 3: false unreachability premise)

reviewed: `b84698d` (fix range `5699fb5..b84698d`) |
reviewedBy: test-engineer | decisionLog: D001, D003, D004, D005, D007, D011, D012, D015, D016 |
window: 2026-12-02 11:30Z–12:10Z | cycle: 3/3 |
recheckCondition: re-run R1–R12 and O1–O4 after any change to `src/app.ts`,
`src/routes/orders.ts`, `src/validation.ts`, `tests/app.test.ts`,
`tests/orders-route.test.ts`, `docker-compose.yml`, or the `Fix T2` / `Fix T6` / `Fix R2`
blocks of `changes/part-1-orders-fix/tasks.md`.

## Method

Read first: `changes/part-1-orders-fix/tasks.md` (task 7, `Fix T6 (cycle 2)`, `Fix R2
(cycle 3)`, and the corrected closure text in the `Fix T2 (cycle 1)` deferred line), this
persona's owner report `changes/part-1-orders-fix/reviews/task-7-test-engineer.md`, the
cycle-2 recheck `changes/part-1-orders-fix/reviews/task-7-fix-t6-recheck.md`, and
`docs/decision-log.md` D004/D007/D015/D016. Then the full files at `b84698d`: `src/app.ts`,
`src/routes/orders.ts`, `src/validation.ts`, `src/middleware/auth.ts`,
`tests/app.test.ts`, `tests/orders-route.test.ts`, `vitest.config.mts`, `package.json`,
`docker-compose.yml`, and the body-parser 2.4.0 source that produces the error shapes
(`node_modules/body-parser/lib/read.js`).

All gates, mutation probes and reachability probes ran on a scratch copy outside the repo
tree with `node_modules` linked; the copy was deleted afterwards. The repo tree and the
shared stack were not touched (no `docker compose up`, no rebuild). No subagents, no commit,
no repo file edited except this report.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| R1 | Blocker R2 — the false premise is corrected | the closure record states the unreachability claim was FALSE and names the path that refuted it | required | evaluated | PASS — "that premise was FALSE (review R2: POST with Content-Encoding gzip + non-gzip body reaches the handler's 500 branch; the original F2 probe missed it)"; the claim is true, re-probed at `5699fb5` |
| R2 | Reachable path fixed — bad gzip body | `POST /v1/orders` + `Content-Encoding: gzip` + `not-gzip-data` answers 400 `{"error":"invalid request body"}` | required | evaluated | PASS — 400 at `b84698d`; same request at `5699fb5` answers 500 `{"error":"internal error"}` |
| R3 | Reachable path fixed — unknown encoding | `Content-Encoding: foo` answers 415 `{"error":"unsupported content encoding"}` | required | evaluated | PASS — 415 at `b84698d`; 500 at `5699fb5` (the old map had no `encoding.unsupported` entry) |
| R4 | Mutation — status fallback | removing the middleware-4xx status fallback fails a test | required | evaluated | PASS — `const status = mapped?.status ?? 500` → 1 failed / 49 passed; the failure is the gzip test (`expected 500 to be 400`) |
| R5 | Mutation — route log shape | reverting the catch log to the whole error object fails a test | required | evaluated | PASS — `console.error(err)` → 1 failed / 49 passed at the repository-rejection test |
| R6 | Cycle-2 regression — integer clause | removing `.int()` still fails a test | required | evaluated | PASS — `.int()` removed → 1 failed / 49 passed; the float-row test fails (`expected 200 to be 500`) |
| R7 | Gates, build then test | typecheck, lint, build exit 0; `build` then `test` green and `dist/tests` not collected | required | evaluated | PASS — all four exit 0; 50 passed after a build; `dist/tests/*.js` present and not collected |
| R8 | Claimed composition | 17 auth + 3 bootstrap + 6 app + 9 repo + 15 route = 50 in 5 files | required | evaluated | PASS — JSON reporter per-file counts match exactly |
| R9 | App-handler 500 log sanitized | the 500 branch logs `err.message` only, never the error object or the request | required | evaluated | PASS by inspection (`src/app.ts`); content is not pinned by a test — O1 |
| R10 | Any reachable trigger left for the handler 500 branch | no known reachable input reaches the 500 branch | required | evaluated | PASS — none found, see Evidence; this is a probe result, not a claim of unreachability |
| R11 | No regression to earlier greens | 401 branches, 400/413/415 bodies, `/healthz`, repository tests, cycle-2 route-log pin all still pass | required | evaluated | PASS — 50 passed, seed-shuffled runs green; `entity.parse.failed` still answers `{"error":"invalid JSON body"}` |
| R12 | Diff hygiene | no weakened or deleted assertion, no absolute path, local name, or non-English text in the added lines | required | evaluated | PASS — one assertion replaced by a stricter `toHaveBeenCalledWith`; added lines carry no absolute path, no home-directory shorthand, no local user name and no non-English text; `git status` clean |
| O1 | App-handler log content is pinned | reverting or deleting the app-handler 500 log fails a test | optional | evaluated | FAIL — revert to `console.error(err)` → 50 passed; deleting the log block → 50 passed |
| O2 | `request.aborted` mapping is pinned | a test covers the abort branch | optional | evaluated | FAIL — removing the `request.aborted` entry keeps 50 passed; the fallback still answers 400, only the message changes |
| O3 | Corrected record text is factually exact | every status and mutation claim in the corrected sentences matches code and tests | optional | evaluated | FAIL — see F1 |
| O4 | Compose schema validation | `docker compose config` accepts the file | optional | evaluated | PASS — exit 0, no warning |

## Findings

### F1 — optional — the corrected closure sentence names the wrong status for one mapping

The `Fix T2 (cycle 1)` closure now reads: "encoding.unsupported and request.aborted now map
to 400 with a regression test". `request.aborted` maps to 400, but `encoding.unsupported`
maps to **415** (`src/app.ts`, `"unsupported content encoding"`), and its regression test
asserts 415. The same overstatement sits in the `Fix R2 (cycle 3)` acceptance line
("reverting either log to whole-object fails a test"): only the route log is pinned, because
no reachable input reaches the app-handler 500 branch (O1).

Scope of the defect: documentation only. The behaviour, the mapping and both regression
tests are correct and probe-verified. No decision rests on the wrong number, which is why
this is optional and not a repeat of the cycle-2 blocker: there the false premise justified
skipping a test, here the wrong status sits next to the test that contradicts it. Fix is two
words: `encoding.unsupported` → 415, and "either log" → "the route log".

### F2 — optional — the app-handler log and the abort mapping stay unpinned, and the record says so only partly

R9 and O1: the sanitized app-handler log is code-only. A revert to `console.error(err)` or a
deletion of the log block leaves 50/50 green, because no reachable input enters that branch.
This is the same status the cycle-2 report gave the route log before it was pinned; here it
is unavoidable without a synthetic trigger or an export, and the honest alternative is the
record, not a test.

O2: the `request.aborted` map entry is cosmetic — the 4xx fallback already answers 400 for
that error (`status: 400`). Removing the entry changes only the body text. No test is
therefore missing a status.

### F3 — note, no action — gzip-plus-oversize answers 400, not 413

`Content-Encoding: gzip` with a decompressed body over the 100 KB limit answers 400
`{"error":"invalid request body"}`; the same oversize body without encoding answers 413. The
cause is body-parser, which re-wraps decompression-stream errors as status 400 and drops the
`entity.too.large` type. Before this diff the same request answered 500, so the change is an
improvement, not a regression. The orders-api delta spec names no status for this case.

## Evidence

Scratch copy outside the repo tree, `node_modules` linked, probes run in-process against
`createApp()` with the setup env, copy deleted after the run.

- R7: `npm run typecheck` exit 0 · `npm run lint` exit 0 ("Checked 15 files") · `npm run
  build` exit 0 · `npm test` 50 passed (5 files) · `npm run build` then `npm test` 50
  passed, `dist/tests` present and not collected.
- R8: JSON reporter — `auth.test.ts` 17, `bootstrap.test.ts` 3, `app.test.ts` 6,
  `orders-repo.test.ts` 9, `orders-route.test.ts` 15; total 50.
- R2/R3 before/after: the `5699fb5` handler (old map, `known[err?.type] ?? 500`) answers 500
  for gzip junk and for `Content-Encoding: foo`; `b84698d` answers 400 and 415.
- R10 probes (handler instrumented on the scratch copy to record entry, `type`, `status`,
  `code`, and every 500-branch execution):
  - reached the handler, all answered 4xx: gzip junk (`status 400`, `code Z_DATA_ERROR`,
    no `type`), deflate junk, br junk, `zstd`, `GZIP` upper case, `gzip ` with a trailing
    space, valid gzip of invalid JSON, valid gzip of a JSON array, gzip over the size limit,
    gzip plus `charset=utf-16`, gzip truncated mid-stream, `encoding foo`,
    `gzip, gzip`, `entity.parse.failed`, raw-socket abort (`type request.aborted`).
  - never reached the handler: valid-JSON `POST` (404), post-auth query variants
    (`status=paid` → route-level 500 from the real-DB failure, `status[]`, `status[0]`,
    percent-encoded, repeated, oversized, `__proto__`, `toString`), `OPTIONS` (200), `PUT`
    (404), `HEAD` (401), invalid chunk size.
  - 500-branch executions across all probes: **0**.
  - Error-shape enumeration at the source: every error `body-parser@2.4.0` emits on the
    mounted `express.json()` path carries status 400, 413 or 415 (`lib/read.js` wraps
    stream, decompression and abort errors with `createError(400, …)`); the router adds
    none. Conclusion recorded honestly: no reachable trigger was found by these probes.
- R11: `--sequence.shuffle=true` seeds 7 and 99 → 50 passed each.
- R12: `git diff 5699fb5..b84698d -- tests src` removals are the old map, the old log line
  and one presence-only assertion replaced by an exact-shape assertion.
- O4: `docker compose config` exit 0.

## Decision log rows checked

- D001 / D003 (scope only from verified claims; repository enforces the scope): unchanged by
  this range; the 401 and scope tests stay green.
- D004 (validate both boundaries, fail closed): the request boundary is now complete — every
  body-parser failure shape answers a 4xx generic body, and the row boundary stays pinned
  (R6).
- D005 (zod at boundaries, Vitest + supertest): both new tests are supertest against
  `createApp()`; no network, pool mocked.
- D007 (invalid input → 4xx, DB error or malformed row → generic 500, details server-side):
  the new mappings sit inside the "invalid input" clause; the 500 paths are unchanged; the
  app log now carries the message only. No decision-log row was added for the refinement and
  none is required — no new layer, route, or contract.
- D011 (reads bypass the service layer, with a comment): unchanged, no test obligation.
- D012 / D015 (folder structure and its amendment): untouched by this diff.
- D016 (`/healthz` liveness, healthcheck target): unchanged; the healthz test stays green.

## Limits

- No coverage provider; the case rests on mutation and reachability probes.
- Probes are in-process against `createApp()`, not against the container image; the stack was
  not rebuilt.
- Mutations are single-point edits; a coordinated rewrite of the handler plus its tests is
  not modelled.
- The reachability result is "no trigger found by this probe set", not a proof of
  impossibility.
- Real-Postgres row types and live latency numbers were not re-measured.

## Verdict

**DEGRADE** — no required row fails. The cycle-2 blocker is closed on both halves: the record
now admits the false premise and names the path that refuted it (R1), and that path is fixed
and pinned — bad gzip body 400, unknown encoding 415, both failing without the mapping or the
fallback (R2–R4). The cycle-2 work is intact: removing `.int()` still fails the float test
(R6), gates are green with 50 tests in the claimed split (R7/R8).

Three optional carries, all documentation or pin-depth, none blocking:

1. `Fix T2` closure says `encoding.unsupported` → 400; code and test say 415. Fix the number.
2. `Fix R2` acceptance says "either log" fails a test; only the route log does.
3. The app-handler log and the `request.aborted` entry stay unpinned — no reachable trigger
   exists to pin them (probe result).

Cycle 3 of 3 is spent with a non-blocking verdict, so this does not go to the user for
remediation. The three carries go to task 8 as record edits.