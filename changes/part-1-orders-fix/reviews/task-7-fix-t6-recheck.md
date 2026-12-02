# Task 7 — targeted recheck of the test-engineer BLOCK (cycle 2: float clause, logging, 500-branch record)

reviewed: `5699fb5` (fix range `09d8c72..5699fb5`; commits `6f26aee` Fix C8, `5699fb5` Fix T6) |
reviewedBy: test-engineer | decisionLog: D001, D003, D004, D005, D007, D011, D012, D015, D016 |
window: 2026-12-02 11:25Z–11:50Z | cycle: 2/3 |
recheckCondition: re-run R1–R9 and O1–O3 after any change to `src/app.ts`,
`src/routes/orders.ts`, `src/validation.ts`, `tests/orders-route.test.ts`,
`tests/app.test.ts`, `docker-compose.yml`, or the task-7 / `Fix C8` / `Fix T6` blocks of
`changes/part-1-orders-fix/tasks.md`.

## Method

Read first: `changes/part-1-orders-fix/tasks.md` (task 7, `Fix C8 (cycle 1)`, `Fix T6
(cycle 2)`, the `Fix T2 (cycle 1)` deferred line where the 500-branch closure now sits),
this persona's owner report `changes/part-1-orders-fix/reviews/task-7-test-engineer.md`,
both delta specs, and `docs/decision-log.md` D012/D015/D016. Then full files at `5699fb5`:
`src/app.ts`, `src/routes/orders.ts`, `src/validation.ts`, `tests/app.test.ts`,
`tests/orders-route.test.ts`, `tests/setup.ts`, `vitest.config.mts`, `package.json`,
`docker-compose.yml`.

All gates and mutations ran on a scratch copy outside the repo tree with `node_modules`
linked; the copy was deleted afterwards. The repo tree and the shared stack were not
touched. No subagents, no commit, no repo file edited except this report.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| R1 | Blocker F1 — float row pins the integer clause | deleting `.int()` from `src/validation.ts` fails the suite | required | evaluated | PASS — 1 failed / 47 passed; the float test fails on `expected 200 to be 500`, i.e. the mutation changes the served status |
| R2 | Blocker F2 — 500-branch deferral record | the closure entry in `tasks.md` exists **and** its premise is true | required | evaluated | FAIL — the entry exists, but "unreachable in the shipped tree" is false (F1 below) |
| R3 | F3 claim — logging spies on both failure paths | removing the catch log fails a test; removing the row-validation log fails a test | required | evaluated | PASS — catch log removed → 1 failure ("maps a repository rejection…"); row log removed → 1 failure ("malformed row (wrong type)…") |
| R4 | Security F1 — catch log is message-only | the catch logs `err.message`, never the driver error object or row values | required | evaluated | PASS by inspection (`tests/orders-route.test.ts` spy asserts presence only — see O1) |
| R5 | Gates in one order, then build-then-test | typecheck, lint, test, build exit 0; `build` then `test` exits 0 and does not collect `dist/tests` | required | evaluated | PASS — 48 passed after a build |
| R6 | Claimed composition | 17 auth + 3 bootstrap + 4 app + 9 repo + 15 route = 48 in 5 files | required | evaluated | PASS — per-file JSON reporter counts match exactly |
| R7 | Health delta landed and pinned | `/healthz` 200 without a token, no data, no DB; compose probes it; a test fails if the route is removed; D016 recorded | required | evaluated | PASS — removing the route fails exactly the healthz test (1 failed / 47 passed); `D016` present |
| R8 | No-query assertions on all 400 variants | all five 400 tests assert the repository was not called | required | evaluated | PASS — injection, missing, empty, repeated, unknown each assert `not.toHaveBeenCalled()` |
| R9 | Scope, privacy, no weakened test | no deleted line in `tests/` or `vitest.config.mts`; added lines carry no absolute path, local name, or non-English text | required | evaluated | PASS — `git diff -U0 09d8c72..5699fb5 -- tests vitest.config.mts package.json` shows additions only; scans for absolute paths, local names and Cyrillic return nothing |
| O1 | Log content is pinned | reverting the catch log to the whole driver error keeps the suite green | optional | evaluated | FAIL — 48/48 green (source change, test still passes) |
| O2 | "wrap in try/catch" structural clause | deleting the route catch keeps the suite green | optional | evaluated | FAIL — 48/48 green; honestly recorded in the closure line as indirect coverage |
| O3 | Status mapping of a client-side decode error | a malformed `Content-Encoding` body answers a client error | optional | evaluated | FAIL — reaches the app 500 branch and answers 500 (F2 below) |
| O4 | Compose schema validation | `docker compose config` accepts the file | optional | notRun | docker CLI not available in this environment; the YAML parses and the api probe target is `/healthz` |

## Findings

### F1 — required — the recorded 500-branch rationale rests on a false premise (R2)

The closure line in `tasks.md` (`Fix T2 (cycle 1)` block, added by `5699fb5`) states: "the
app error-handler 500 branch is unreachable in the shipped tree (POST valid JSON → 404,
parser errors map to 400/413/415, the route catches its own errors) … No test added".

Two of the three clauses are true and re-verified: a valid-JSON `POST /v1/orders` answers
404, and the three mapped parser types answer 400/413/415. The third clause is false, and
so is the conclusion drawn from it:

- `POST /v1/orders`, `Content-Type: application/json`, `Content-Encoding: gzip`, body
  `not-gzip-data` → **500 `{"error":"internal error"}`**. The app handler executes its 500
  branch: its `console.error(err)` fires with the zlib error (`code: Z_DATA_ERROR`,
  `status: 400`). Reproduced 3 of 3 times in-process through supertest against
  `createApp()` — no export, no synthetic route, no flakiness.
- A raw-socket aborted upload (`Content-Length: 100`, 6 bytes sent, socket closed) reaches
  the same branch as `type: "request.aborted"` and is logged the same way.

Both are client input, both are affordable as tests today. The "no test added" decision
was justified by unreachability, so that justification no longer holds; the deferral is
closed on paper with an inaccurate fact.

Own correction: the unreachability claim originated in the task-7 report's F2, which
probed only `POST` with valid JSON and the three mapped parser types. Body-parser emits
more error shapes than that, and this recheck corrects the record. The fix is small and
fits `Fix T6`'s scope: either (a) add one supertest case for the undecodable
`Content-Encoding` body, plus map that error to 400 so the test pins a sensible status,
or (b) keep the deferral and restate it truthfully ("reachable via undecodable
`Content-Encoding`; currently 500 by the catch-all; test deferred to …"). Option (a) is
one test and one map entry; option (b) is one corrected sentence.

### F2 — optional — a client error is answered with 500 and the whole error is logged (O3)

Consequence of F1's first probe: `err.type` is undefined for the zlib failure, so
`known[err?.type] ?? 500` turns a malformed client body into a server-error response, and
`console.error(err)` writes the full error object, including a stack trace with local
paths and `node_modules` frames, to the server log. No internals reach the client (the
body stays `{"error":"internal error"}`) and the orders-api delta spec names no status for
this case, so this is a mapping-quality and log-hygiene finding, not a leak. It is
pre-existing (`src/app.ts`'s map is unchanged by this range), not a regression here.

### F3 — optional — the logging clause is pinned by presence, not content (O1)

`expect(console.error).toHaveBeenCalled()` cannot distinguish the sanitized call from a
revert to `console.error(err)`: that revert keeps 48/48 green. The security F1 fix is
therefore code-only, unpinned. One extra assertion on the second argument (a string, and
one that does not contain the mocked row value) closes it.

### F4 — optional, no action — the try/catch clause stays unpinned, and that is recorded

Deleting the route catch leaves the suite green because the app handler returns the same
generic 500. This is the "indirect coverage" the closure line describes, and the
description is accurate; structure should live in the record, not in a test.

## Evidence

Scratch copy outside the repo tree, `node_modules` linked, copy deleted after the run.

- R5: `npm run typecheck` exit 0 · `npm run lint` exit 0 ("Checked 15 files") · `npm test`
  48 passed (5 files) · `npm run build` exit 0 · `npm run build` then `npm test` 48 passed,
  `dist/tests` present and not collected.
- R6: JSON reporter — `auth.test.ts` 17, `bootstrap.test.ts` 3, `app.test.ts` 4,
  `orders-repo.test.ts` 9, `orders-route.test.ts` 15; total 48.
- R1: `total_cents: z.number().int()` → `z.number()` → 1 failed / 47 passed, failure text
  `expected 200 to be 500` at the float test.
- R3: catch log block deleted → 1 failed / 47 passed (DB-rejection test). Row-validation
  log block deleted → 1 failed / 47 passed (malformed-row test).
- R7: `app.get("/healthz", …)` block deleted → 1 failed / 47 passed (healthz test).
  `docker-compose.yml` api healthcheck is `wget -qO- http://127.0.0.1:3000/healthz`.
- R8: all five 400 tests in `tests/orders-route.test.ts` assert
  `listOrdersMock).not.toHaveBeenCalled()`.
- R9: no removed lines under `tests/` or `vitest.config.mts`; added-line scans for
  absolute paths, local names and Cyrillic are empty.
- O1: catch log reverted to `console.error("orders query failed", err)` → 48 passed.
- O2: catch body replaced with `throw err` → 48 passed.
- F1: `POST /v1/orders` + `Content-Type: application/json` + `Content-Encoding: gzip` +
  body `not-gzip-data` → 500 `{"error":"internal error"}`, handler log fired, 3 of 3
  runs; valid-JSON `POST` → 404; `charset=utf-16` → 400; raw-socket abort → handler log
  fired with `type: "request.aborted"`.
- Determinism re-check: `--sequence.shuffle=true` seeds 7 and 99 → 48 passed each.

## Decision log rows checked

- D001 / D003 (scope only from verified claims): unchanged by this range and still pinned
  by the existing scope tests; not re-probed beyond a green suite.
- D004 (validate both boundaries, fail closed): R1 closes the last unpinned boundary
  clause (`total_cents: integer`); the request boundary is pinned by R8.
- D005 (zod at boundaries, Vitest + supertest): the new float test is supertest against
  `createApp()`; no network, pool mocked.
- D007 (generic 500 on DB failure or malformed row; details logged server-side): R3 and
  R4 keep both failure paths generic and logged; F2 adds one app-level case outside the
  orders-api contract.
- D011 (reads bypass the service layer, with a comment): unchanged, no test obligation.
- D012 / D015 (folder structure and its amendment): `src/validation.ts` is now enumerated
  by D015; the route's imports still respect the inward dependency rule.
- D016 (`/healthz` liveness, healthcheck target): R7 verifies the endpoint, its guard and
  the compose probe target.

## Limits

- No coverage provider; the case rests on mutation probes.
- Mutations are single-point edits on a copy; a coordinated rewrite of validation plus
  route is not modelled.
- The reachability probe is in-process against `createApp()` at `5699fb5`, not against the
  container image; the compose file was not schema-validated (O4) and the stack was not
  rebuilt.
- The abort case was reproduced once over a raw socket; only the `Content-Encoding` case
  was repeated for determinism.
- Real-Postgres row types and the live warm-token numbers were not re-measured.

## Verdict

**BLOCK** — one required row fails (R2) through the inaccurate premise recorded in
`tasks.md`. The two blockers this recheck was asked to clear are otherwise lifted and
mutation-proven: the float row now fails the suite when `.int()` is removed (R1), and both
failure-path logs are pinned by `console.error` spies (R3). Gates, composition, the health
delta and the 400-variant assertions all check out at `5699fb5`.

The remaining blocker is narrow and cheap: the recorded rationale says the app 500 branch
is unreachable, and it is reachable from unauthenticated client input — an undecodable
`Content-Encoding` body answers 500 `{"error":"internal error"}` deterministically through
supertest. Either add that one case (and map the error to 400) or restate the deferral
truthfully; then this row closes and the task-7 test verdict is DEGRADE at worst, on the
optional findings O1 and O3.