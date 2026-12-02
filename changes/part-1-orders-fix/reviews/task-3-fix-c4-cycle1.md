# Task 3 / Fix C4 (cycle 1) — adversarial remediation recheck

reviewed: `33321df` (range `a8d3bce..33321df`; commits `d179e6b` + `33321df`) | reviewedBy: adversarial
(same reviewer that issued the task-3 BLOCK) | decisionLog: D004, D007, D014 (+ D003, D006, D012 touched
by file scope) | window: 2026-12-02 10:26Z–10:35Z | cycle: 1/3 | recheckCondition: test gate made
order-independent (`npm run build && npm test` green) and all four gates re-run.

## Scope and method

Read first: `changes/part-1-orders-fix/tasks.md` (entry "Fix C4 (cycle 1)"),
`changes/part-1-orders-fix/reviews/task-3-adversarial.md` (F1/C4 and the optional findings F2, F3, F5,
F7), `changes/part-1-orders-fix/proposal.md` (annotation refresh), `docs/decision-log.md` (D004, D007,
D014). Unchanged task-3 scope (compose service, `db/init.sql`, `src/db.ts`) was already evidenced in
the blocking report and is not re-argued here; this recheck attacks the fix diff only.

Bias applied: disprove the fix. Five attacks: (1) does the malformed-body probe now return the claimed
contract, (2) is the guard non-vacuous or does it pass for the wrong reason, (3) does the new test /
config / middleware add a failure path of its own, (4) are the gates green *in the tree as delivered*,
not only in one command order, (5) do the four cheap hardening items actually hold.

Executed: `npm run typecheck`, `npm run lint`, `npm test` (twice), `npm run build`, `npm test` again
after the build, `npx vitest list`, `npx vitest run tests/app.test.ts`, a no-handler control app built
inline (temporary probe file, deleted), `npm run dev`-equivalent server on free ports with
`curl` probes for malformed JSON, a 200 KB body, and an unknown route, `PORT=abc` and `PORT=70000`
startup probes, source reads of `src/app.ts`, `src/server.ts`, `src/routes/orders.ts`, `src/db.ts`,
`package.json`, `tsconfig.json`, `vitest.config.ts`.

Runtime state left as found: no listeners remain on the ports used, every process this recheck started
is stopped, the temporary probe file was deleted, `git status --porcelain` is empty, and the tracked
tree is unchanged. `docker` is not available in this recheck environment, so the db container was
neither inspected nor touched; the compose-file change is judged from the file plus
`docker compose` semantics, not from a runtime probe (see E5).

## Rubric 1 — code-reviewer

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| C1 | diff surface | touches only the declared file set | required | evaluated | pass — `src/app.ts`, `src/server.ts`, `docker-compose.yml`, `vitest.config.ts`, `tests/setup.ts`, `tests/app.test.ts`, `changes/…/proposal.md` are exactly the declared `Files:`; `tasks.md` + the blocker report are process documents; the empty `tests/.gitkeep` deletion is the acknowledged staging blemish, not a finding (per brief). Record-only: the 404 fallthrough still answers Express HTML (`Cannot POST /v1/nope`), which leaks nothing and belongs to the task-7 route contract |
| C2 | acceptance criteria | each has evidence in code and at runtime | required | evaluated | pass — 400 + `application/json` + `{"error":"invalid JSON body"}` reproduced against a live server (E1) and by the guard (E2); guard proven to fail without the handler (E3); PORT/loopback/init.sql-note items verified (E5, E6). The "gates green" clause is judged separately at T1 and does not hold as delivered |
| C3 | type escapes | no `any`/cast at a trust boundary | required | evaluated | pass — the handler reads `err?.type` through the `ErrorRequestHandler` signature; no `as` and no `any` added anywhere in the diff |
| C4 | new failure paths | the path the fix adds is closed | required | evaluated | pass for the reported path — `express.json()` parse failure is now mapped to a generic JSON 400 and never reaches Express's default HTML/stack handler; the control app without the middleware returns `text/html` with `<pre>SyntaxError: …</pre>` containing absolute paths (E3), so the mapping is doing real work. Optional finding F3 covers the sibling body-parser client errors (413/415) that this handler folds into 500 |
| C5 | committed junk | no TODO/FIXME/debug leftovers | required | evaluated | pass — the only added `console.*` is the deliberate, commented `console.error(err)`; see F2 for its log-hygiene side effect |
| C6 | size / duplication | no copy-paste, no oversized functions | optional | evaluated | pass — 11-line middleware, 19-line test, 7-line vitest config |
| C7 | naming | names do not lie | optional | evaluated | pass — `errorHandler: ErrorRequestHandler` is what it is; the comment names the contract it implements (D004/D007) and is accurate about the response, but "never reaches the response" undersells that the error object is logged verbatim (F2) |
| C8 | active decisions | nothing contradicts D001–D014 | required | evaluated | pass — D004 (fail closed, generic 500) and D007 (invalid input → 400, details server-side only) are implemented as written for the body-parse path; D014 untouched by the compose comment/loopback edit; D012 not violated (middleware stays in `src/app.ts`) |
| C9 | plan consistency | amended plan documents describe the tree | optional | evaluated | pass — the annotation refresh is now correct against the eight-task split: A2 "task 7 depends on 5 and 6" matches the tasks table, A3 "tasks 5–7 have explicit test plans; 1–4 by git evidence / gates / docker smoke; task 8 by review" matches the Testing Strategy, A6 "behavior tasks 5–7" matches the delta requirements, and "Part 1 produces ~8" is consistent with the nine commits the task list implies |

## Rubric 2 — security-auditor

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| S1 | secrets | no keys/tokens/secrets in the diff | required | evaluated | pass — `tests/setup.ts` sets `postgres://placeholder/test` and `test-secret-placeholder`, labelled as placeholders; no real credential, and no `.env` is tracked |
| S2 | sinks | parameterized or allowlisted | required | evaluated | pass — the diff adds no SQL, shell, or URL sink; the only SQL in the tree is the untouched `d78eb51` snapshot (task 1/7 scope) |
| S3 | authorization | no new data path or permission change | required | evaluated | pass — the fix changes error output only; the one route and its (absent) auth are unchanged, and auth remains task 5 |
| S4 | PII / logs | nothing sensitive emitted | required | evaluated | pass with finding F2 — the response is generic, but `console.error(err)` prints body-parser's `err.body`, so the raw malformed request body is written to server logs (marker string reproduced in the log, E4); response-side exposure is zero |
| S5 | network surface | exposed surfaces tightened or justified | required | evaluated | pass — the db port is now `127.0.0.1:5432:5432` with the reason inline; nothing else is published by this diff |
| S6 | dependencies | no new dependency, CVE check unchanged | optional | evaluated | pass — the diff adds no package; `supertest` and `vitest` were already dev dependencies from task 2 |

## Rubric 3 — test-engineer

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| T1 | gates | full run green (typecheck, lint, test, build) | required | evaluated | **fail — F1**: typecheck, lint and build exit 0, but `npm test` exits 1 in the delivered tree: `npm run build` emits `dist/tests/app.test.js` (tsconfig `include: ["src","tests"]`, `rootDir: "."`), vitest collects it, and the run dies with `Vitest cannot be imported in a CommonJS module using require()` — `Test Files 1 failed \| 1 passed (2)`. Reproduced twice, and `npx vitest list` reports `No test suite found in file dist/tests/app.test.js`. The guard therefore does not run as the claim states ("npm test shows 1 test"); it runs only while `dist/` is absent, i.e. the gate is order-dependent and is broken by the project's own build step |
| T2 | new behavior | covered by a test | required | evaluated | pass with record-only note — the 400 branch is asserted on the exact body and on `application/json`; the 500 branch has no test and no reachable trigger in the tree, which is acceptable for a fail-closed default but means the second half of the claim is unverified |
| T3 | assertion target | asserts the contract, not internals | required | evaluated | pass — status, `content-type` and exact generic body; no assertion on the middleware's identity or on stack text |
| T4 | edge cases | boundary/failure paths | optional | evaluated | pass with record-only note — one malformed shape (`{"broken":`); empty body, wrong charset and oversized body are unexercised (oversized was probed manually, F3) |
| T5 | existing tests | nobody's suite weakened | required | evaluated | pass — no test existed before; `--passWithNoTests` is now inert because a test file exists, and no assertion was relaxed |
| T6 | fixtures | no order/network/clock dependence | required | evaluated | pass — `supertest` binds an ephemeral socket, `tests/setup.ts` provides placeholders only, `pg.Pool` is lazy so no connection is attempted, and the test is deterministic across repeated runs |

## Rubric 4 — web-performance-auditor

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| W1 | applicability | is this a UI change | required | evaluated | no — server middleware, test config and compose file; no client bundle, no rendered route |
| W2–W6 | measurands | LCP/INP/CLS, indication, critical path, layout, a11y | optional | notApplicable | follows W1; the delta specs define no presentation surface |

## Evidence rows

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| E1 | blocker reproduction | malformed POST against the fixed app | required | evaluated | `POST /v1/orders?status=paid` with body `{"broken":` → `HTTP=400`, `application/json; charset=utf-8`, exactly `{"error":"invalid JSON body"}`; the response carries no stack, no `<pre>`, no path |
| E2 | guard runs | the committed test executes and passes | required | evaluated | `npx vitest run tests/app.test.ts` → 1 file, 1 test passed; it fails only because of the compiled duplicate (F1) |
| E3 | guard non-vacuity | test fails without the middleware | required | evaluated | control app with `express.json()` and no error middleware: same request → `400 text/html`, `<pre>SyntaxError … at body-parser/lib/types/json.js:93:21</pre>`, absolute working-directory paths present. Both status and body assertions would fail, so the guard is not vacuous |
| E4 | log hygiene | what reaches server logs | optional | evaluated | the malformed body is logged verbatim (`MARKER-hunter2` found in the captured log), because body-parser attaches the raw body to the error; see F2 |
| E5 | hardening: db port | loopback-only publish | required | evaluated | `docker-compose.yml` publishes `127.0.0.1:5432:5432` with an inline rationale; `docker` is unavailable here, so no runtime probe was possible — judged from the file, which is the complete change |
| E6 | hardening: PORT | invalid values abort startup with a named message | required | evaluated | `PORT=abc` and `PORT=70000` both exit before `listen` with `Invalid PORT value: <value>`; the previous `ERR_SOCKET_BAD_PORT … NaN` is gone |
| E7 | hardening: init.sql note | empty-volume caveat stated where the reader hits it | required | evaluated | inline comment next to the init mount names the `docker compose down -v` recovery; task 8's README carry is still open by design |
| E8 | cleanliness | nothing left running, tracked tree unchanged | required | evaluated | no listeners on the ports used, no stray server/vitest processes, temporary probe file deleted, `git status --porcelain` empty; `dist/` was already present before this recheck (its file mtimes were refreshed by the build gate, contents unchanged) |

## Findings

**F1 (required, row T1) — the fix's own build step breaks the test gate, so "gates green" does not hold
in the delivered tree.**

```
npm run build            -> exit 0, emits dist/tests/app.test.js (+ dist/tests/setup.js)
npm test                 -> exit 1
  Test Files  1 failed | 1 passed (2)
  Error: Vitest cannot be imported in a CommonJS module using require().
    ...\dist/tests/app.test.js:7:18
```

`tsconfig.json` compiles `tests` alongside `src` (`include: ["src","tests"]`, `rootDir: "."`), and the
new `vitest.config.ts` sets only `setupFiles`, so the default collection still walks `dist/` in this
version (5.1.2): `npx vitest list` stops on `No test suite found in file dist/tests/app.test.js`.
Consequences worth stating plainly:

- `npm run typecheck && npm run lint && npm test && npm run build` (the task's documented order) passes,
  and then leaves the working tree in a state where the very next `npm test` fails. Any CI or reviewer
  that builds before testing gets red on the first run.
- The failure mode is the same CommonJS/ESM mismatch the config already warns about (F4), so it is not
  a one-off environment quirk.
- `dist/tests/` also means test code ships in the build artifact the task-4 Dockerfile copies.

Minimal remediation, one line in the new config (or its build counterpart): restrict collection to the
source tests (`include: ["tests/**/*.test.ts"]`, or `exclude` with `dist/` added to the defaults), or
keep `tests` out of the `tsc` build. Either closes the row; nothing else in the fix needs to change.

**F2 (optional, row S4/C7) — the error handler writes attacker-controlled request bytes into the logs.**
`console.error(err)` prints body-parser's full error object, which carries `err.body` — the raw
malformed payload. Repro: a `{"password":"MARKER-hunter2", …` body produced a 400 with a clean generic
response, and the marker text appeared verbatim in the server log. Fail-closed on the response side is
intact; the note is that partially typed credentials end up in logs, so logging `err.type`/`err.message`
(next to the parse position, which the message already contains) would keep the diagnostic value
without the payload.

**F3 (optional, row C4) — client-side body errors other than `entity.parse.failed` are reported as 500.**
A 200 KB body answered `HTTP 500 {"error":"internal error"}`: body-parser raises `entity.too.large`
(413) and `charset.unsupported` (415), and the handler's binary mapping turns them into server errors.
It is fail-closed and matches the claim as written ("anything else → 500"), so it is not a blocker, but
a 4xx-passthrough on `err.status`/`err.statusCode` when it is a client error would keep monitoring
honest. Optional, and only worth doing if the contract is being touched anyway.

**F4 (record-only, row T1/S5) — the new vitest config loads as CommonJS.**
Every run prints: `Your Vite config uses features that are unsupported by configLoader: 'native' … ESM
syntax in a file loaded as CommonJS (vitest.config.ts:1:1). Use a .mjs extension or set "type":
"module"`. Harmless today, and it is the same package-type mismatch behind F1; recording it so the
next config change does not rediscover it.

**F5 (record-only, row T2) — the 500 branch of the middleware is untested.** No route in the tree
rejects or throws, so the branch is unreachable from a test without adding a fixture route. Not required
by the Testing Strategy ("tasks 1–4 carry no unit tests by design"); noted so the guard's coverage is
not over-read as "the whole error contract is proven".

Acknowledged and not counted: `d179e6b` carries only the `tests/.gitkeep` deletion (staging accident,
implementation in `33321df`, squash cleanup pending the user), per the brief.

## Verdict

**BLOCK** — the original C4 defect is genuinely fixed (malformed POST → `400 application/json`
`{"error":"invalid JSON body"}`, no stack, no paths; the control probe proves the response changes
because of the middleware), and the three hardening items plus the annotation refresh hold as claimed.
One required row fails: the test gate is red in the tree as delivered, because the fix's test file is
also compiled into `dist/` and collected by vitest, so `npm test` exits 1 after any `npm run build`.
That directly contradicts the acceptance criterion "gates green … npm test shows 1 test". It is a
one-line config or build-scope fix, and this is the only required failure.

Decision-log rows checked: D003 (repository requires merchantId — end state in task 6; this diff adds no
scope-less data path), D004 (validate both boundaries, fail closed with a generic response — implemented
for the body-parse path, S4 row), D006 (compose + `db/init.sql` — changed only by the loopback publish
and the volume comment, both consistent), D007 (invalid input → 400, everything else → generic 500,
details server-side only — implemented as written; F3 is the only place the mapping is coarser than the
letter), D012 (folder structure — middleware stays in `src/app.ts`, no new layer), D014 (one-command
isolated startup — untouched, task 4 still owns the api service).

cycle: 1/3 · recheckCondition: after the test-gate fix, `npm run build && npm test` green from the built
tree (plus the documented order), all four gates re-run, and the guard re-proven to fail without the
middleware. Optional F2/F3/F4 can ride along or be deferred; none of them blocks.