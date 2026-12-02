# Task 3 — adversarial review

reviewed: `a8d3bce` (range `97ad65c..a8d3bce`, 8 files, +241/−26) | reviewedBy: adversarial (1 fresh context) | decisionLog: D001, D002, D003, D004, D005, D006, D007, D008, D009, D010, D011, D012, D013, D014 | window: 2026-12-02 10:18Z–10:24Z | recheckCondition: diff changed / gates re-run / spec amended

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`, both delta
specs (`specs/orders-api/spec.md`, `specs/tenant-auth/spec.md`), `CONTEXT.md`, `AGENTS.md`,
`docs/decision-log.md` (D001–D014). No living `specs/` directory exists; every row below was judged
against the delta specs plus the task-3 claim.

Bias applied: disprove. The claim ("docker compose up -d creates and seeds the table; `npm run dev`
serves the buggy 200 payload; gates green") was attacked on four fronts: (1) is each acceptance
criterion evidenced by code *and* by an executed command, (2) does anything new in the diff create a
failure path the step did not handle, (3) do the plan amendments describe the tree as it now is,
(4) privacy and language of the committed amendments.

Executed: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm audit`,
`npm ls --depth=0`, `docker compose version`, `docker compose config`, `docker compose ps`,
`docker inspect` on the db container, `psql` against the running db, `pg_isready`, a scratch
`postgres:16-alpine` container built from `db/init.sql` (created, inspected, removed),
`npm run dev` + `curl` smoke on a free port, `node dist/src/server.js` smoke on a free port,
two throwaway gate probes inside `src/` (deleted immediately), `PORT=abc` startup probe.

`src/routes/orders.ts` is the `d78eb51` snapshot, not part of this diff. Its defects — `as string`,
string-concatenated SQL, missing `await`, unknown status echoed into SQL — are task 1's deliverable
and task 7's fix, and the task-3 acceptance explicitly expects the buggy payload. The lint `info`
pointing at that file is expected and is not a finding here.

Runtime state was left as found: the review did not tear down the named volume (shared state), and
the scratch container and every process this review started are stopped. `git status` is clean.

## Rubric 1 — code-reviewer

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| C1 | diff surface | touches only spec tasks and Discovered Tasks | evaluated | pass with finding F2 — the four code files are exactly task 3's declared set; the plan amendments are process documents; the amendments are internally stale in one place |
| C2 | acceptance criteria | each has evidence in code (file/path) | evaluated | pass — `db/init.sql` (table, tenant-first index, three seed rows for `m-1`/`m-2`), `docker-compose.yml` (service, healthcheck, read-only init mount, named volume), `src/app.ts` (factory + `/v1` mount), `src/server.ts` (`PORT ?? 3000`); all four also exercised at runtime (E2, E3) |
| C3 | type escapes | no `any`/casts at trust boundaries | evaluated | pass — `grep` for `any`/`as T`/generic casts across `src/app.ts` and `src/server.ts` returns nothing; `Number(process.env.PORT ?? 3000)` narrows by conversion, not by assertion |
| C4 | new failure paths | handled or explicitly rethrown with a comment | evaluated | **fail — F1**: `app.use(express.json())` adds a request-body parse path with no error middleware anywhere in `src/`; the failure returns a non-JSON Express default page, and in the default (unspecified `NODE_ENV`) run it carries a stack trace with absolute local filesystem paths |
| C5 | committed junk | no TODO/FIXME/debug leftovers | evaluated | pass — the only `console.*` added is the startup line in `src/server.ts`; no `TODO`/`FIXME`/`XXX`/`HACK`/`debugger` |
| C6 | size / duplication | no >30-line copy-paste, no >200-line function | optional | pass — 18-line SQL file, 23-line compose file, 10-line and 6-line modules; no duplication |
| C7 | naming | names do not lie | optional | pass with finding F3 — `createApp` is a factory as its comment says, `ordersRouter` is mounted at `/v1` and the handler is `/orders`, so the documented URL matches reality; one conversion is unnamed as a validator |
| C8 | active decisions | nothing contradicts D001–D014 | evaluated | pass — D006 (Postgres 16 + `db/init.sql` as assumption) and D014 (compose orchestrates db, api joins at containerization) are implemented as written; D012 does not forbid `app.ts`/`server.ts` at the `src/` root; D003/D004 bind the end state, and no scope-less query path is added by this diff |

## Rubric 2 — security-auditor

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| S1 | secrets | no keys/tokens/secrets in the diff | evaluated | pass — `POSTGRES_USER/PASSWORD: postgres` is the documented dev placeholder (same value already public in `.env.example`); no `.env` is tracked; no token or key added |
| S2 | SQL/shell/URL sinks | parameterized or allowlisted | evaluated | pass — the diff adds no sink: `db/init.sql` is static DDL/DML with literal seed data, and the only SQL that reaches the network is the `d78eb51` snapshot (task 1/7, excluded by the brief) |
| S3 | authorization | new data/permissions checks | evaluated | pass by plan — the route becomes reachable unauthenticated, which is the mandated snapshot: auth is task 5 and the fixed route task 7; the reachable data is three placeholder seed rows with no PII |
| S4 | PII / logs / third parties | nothing sensitive emitted | evaluated | pass — one startup `console.log` of the listen URL; no outbound calls; no PII in seeds (`m-1`/`m-2`, synthetic orders) |
| S5 | dependencies | version pinning + CVE check | evaluated | pass with finding F4 — no npm dependency is added by this diff (`npm audit`: 0 vulnerabilities, all 13 direct deps public-registry); the docker image is pinned to the `16-alpine` minor tag, not a digest |
| S6 | file/network surfaces | validated, or none exist | evaluated | pass with finding F5 — one read-only bind mount (`db/init.sql`) and one published port; the port is published on all host interfaces with superuser credentials |

## Rubric 3 — test-engineer

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| T1 | gates | full run green (tests, lint, typecheck, build) | evaluated | pass — `typecheck` 0, `lint` 0 (1 info, the mandated snapshot), `test` 0 (no test files, `--passWithNoTests`), `build` 0 emitting `dist/src/{app,db,server}.js`; non-vacuity proven by probes (E4) |
| T2 | new behavior | covered by a test from the Testing Strategy | notApplicable | the strategy states "Tasks 1–4 carry no unit tests by design … docker + curl smoke (3, 4)"; the smoke was executed instead (E3) |
| T3 | assertion target | asserts the spec criterion, not internals | notApplicable | no test was added or changed by this task |
| T4 | edge cases | empty/boundary/failure paths tested | notApplicable | same as T2; the failure path that this diff *does* add is reported under C4 instead of being silently skipped |
| T5 | existing tests | nobody's suite tweaked to pass | notApplicable | the repo still has no test suite (`No test files found`) |
| T6 | fixtures | no order/network/clock dependence | notApplicable | the only fixture-shaped data is `db/init.sql`'s fixed seed, which is deterministic (E2) |

## Rubric 4 — web-performance-auditor

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| W1 | applicability | is this a UI change | evaluated | no — compose file, SQL seed, and two server modules; no client bundle, no rendered route, no browser entry point |
| W2 | measurand | LCP/INP/CLS for the changed route | notApplicable | follows W1 |
| W3 | indication | tool/device/window/delta vs baseline | notApplicable | follows W1 |
| W4 | critical path | no unbounded deps, lazy-load per spec | notApplicable | follows W1; the delta specs define no presentation surface |
| W5 | layout thrash | no forced reflow in touched UI | notApplicable | no UI code touched |
| W6 | a11y | no a11y regressions in touched UI | notApplicable | no UI code touched |

## Governance artifacts (privacy, English, consistency)

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| P1 | privacy | no brief text, absolute paths, local usernames, personal data, secrets | evaluated | pass — scan of the whole diff for host path prefixes, home-directory names and sibling folders: none; no brief wording quoted; seed identifiers are synthetic |
| P2 | language | everything committed is English | evaluated | pass — Cyrillic codepoint scan over the diff: zero hits; non-ASCII is limited to em dashes in the Markdown amendments |
| P3 | consistency | amendments describe the tree as committed | evaluated | pass with finding F2 — `docs/decision-log.md` D014 and the tasks.md renumbering match the code; two proposal annotation blocks still reference the pre-split numbering |

## Evidence rows

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| E1 | compose runtime | `docker compose up -d` produced a working db | evaluated | container `zenith-assessment-db-1` running, `(healthy)`; `docker compose config` resolves to `postgres:16-alpine`, port 5432, the `:ro` init mount and the `pgdata` volume; healthcheck `pg_isready -U postgres -d zenith` implemented as the task states |
| E2 | from-scratch init | `db/init.sql` creates and seeds on a clean data dir | evaluated | separate scratch `postgres:16-alpine` container with the same init mount: `orders` table with the four columns and `orders_merchant_status_idx` created, rows `o-1 m-1 1200 paid`, `o-2 m-1 3400 pending`, `o-3 m-2 9900 paid`; re-applying the file is a no-op (`INSERT 0 0`, count still 3); container removed afterwards. The named volume was NOT torn down, so "seeds an already-initialised volume" is out of evidence scope |
| E3 | dev smoke | `npm run dev` + `GET /v1/orders?status=paid` | evaluated | `API listening on http://localhost:3000`; `HTTP=200` body `{"orders":{}}` exactly as the acceptance predicts; repeated `status` and an injection payload also return the same 200 placeholder |
| E4 | gate non-vacuity | typecheck/lint actually cover the new modules | evaluated | temporary `src/__typecheck_probe.ts` (`const x: number = "s"`) → exit 1, `TS2322`; temporary `src/__lint_probe.ts` (`debugger;`) → exit 1; both deleted, `git status` clean |
| E5 | build output | build artifact is runnable | evaluated | `PORT=3100 node --env-file=.env dist/src/server.js` → `{"orders":{}}` on `GET /v1/orders?status=paid` |
| E6 | crash surface (out of scope) | rejected query behaviour | evaluated | `GET /v1/orders?status='` makes the snapshot handler reject unawaited; the process dies (`Node.js v26.7.0`, `unterminated quoted string`) — the known task-1/task-7 defect, recorded only as proof the smoke was real, not as a task-3 finding |
| E7 | cleanliness | nothing left running or staged | evaluated | no listeners on 3000/3100/3101, no leftover `tsx`/`node` processes, scratch container removed, `git status --porcelain` empty before this report was written |

## Findings

**F1 (required, row C4) — the app factory adds a request-body parse path with no error handling, and
its failure response is not the JSON error contract.**

`src/app.ts` calls `app.use(express.json())`, and no error middleware exists anywhere in `src/`
(`grep` for an `(err, req, res, next)` handler: none). Reproduction against a running server:

```
curl -X POST -H 'Content-Type: application/json' --data '{bad json' \
     "http://localhost:3000/v1/orders?status=paid"     -> HTTP 400, HTML body
```

The body is Express's default error page: `<pre>SyntaxError: … at JSON.parse … at
body-parser/lib/types/json.js:93:21 …</pre>` — stack frames and **absolute local filesystem paths**
in the response. With `NODE_ENV=production` set the stack disappears but the body is still HTML, not
JSON. Nothing in the repo sets `NODE_ENV` (`src/server.ts`, `docker-compose.yml`, `package.json`
scripts), so the leaking variant is the default for both the `npm run dev` path and the future
containerized path.

Why this is a task-3 defect and not part of the snapshot bug: the middleware arrives in this diff,
and no route in this task reads a body — the only route is a `GET` whose input is `req.query`. The
one line buys nothing for the acceptance criteria and creates the only failure path this step does
not own. It also sits outside the D007 contract ("invalid input → 400 … details server-side only")
that task 7 must make true for the same endpoint.

Minimal remediation, either one:

1. delete `app.use(express.json())` — nothing in this task or in task 7's declared tests posts a
   body; or
2. keep it and add a three-line JSON error handler after the router that maps parse failures to
   `400 {"error":"invalid request"}`, and set `NODE_ENV` in the compose api service at task 4.

After the fix, only `npm run typecheck && npm run lint && npm test && npm run build` plus one POST
curl are needed to close this row.

**F2 (optional, rows C1/P3) — the renumbering left two annotation blocks describing the old plan.**
`tasks.md` was correctly renumbered to eight tasks (4 = containerization, 5 = auth, 6 = repository,
7 = fixed route, 8 = docs) and `proposal.md`'s Approach section was updated, but the same file's
self-check block still says "A2: … task 6 depends on 4 and 5", "A3: tasks 4–6 have explicit test
plans … task 7 (docs)", "A6: behavior tasks 4–6 map 1:1 … and 7 (deliverable docs)" — after the split
these describe tasks 4 (no test plan), 5–7 (behaviour) and 8 (docs). The Notes line "Part 1 produces
~7 [commits]" also predates the added task. A reader checking A3 against the current Testing Strategy
("Tasks 1–4 carry no unit tests by design") gets a direct contradiction. One pass over the
annotations brings the file back in line; nothing in the code depends on it.

**F3 (optional, row C4/C7) — `PORT` conversion has no guard or comment.** `Number(process.env.PORT ??
3000)` accepts any string; `PORT=abc` dies at startup with
`RangeError [ERR_SOCKET_BAD_PORT] … Received type number (NaN)` and a full stack. Failing fast is
defensible for a dev listener, but the intent is unstated and the message does not name `PORT`.
Either validate inside the same `if` style `src/db.ts` uses, or one comment saying an invalid `PORT`
is meant to abort startup.

**F4 (optional, row S5) — the database image is pinned by tag, not digest.** `postgres:16-alpine`
floats across patch releases, which is the usual trade-off, but it means "reproducible" in D006
covers the schema file, not the engine binary. No image CVE scan was run in this review (no scanner
available in the review environment); `npm audit` covers only the JS side and reports 0
vulnerabilities. A digest in `docker-compose.yml` (and the same image in the task-4 `Dockerfile`)
closes this, or one README line stating that image patches are accepted.

**F5 (optional, row S6) — the database port is published on every host interface.** `"5432:5432"`
binds `0.0.0.0` and `[::]`, and the credentials are the superuser pair `postgres`/`postgres`. The
placeholder status is documented in the compose file; the network exposure is not. For a local dev
database the tighter form is `"127.0.0.1:5432:5432"`, which changes nothing for `npm run dev` or for
the task-4 api service (it connects over the compose network, not the host port).

**F6 (record-only, row C1) — task 3's `Files:` line does not list the plan documents that ride along.**
`proposal.md`, `tasks.md`, `docs/decision-log.md` (D014) and the task-2 review report are in the same
commit and are visible in its message, and the review brief treats them as process documents, so this
is not a scope break. Recording it here means converge can amend the task line instead of a later
reader concluding the commit overreached.

**F7 (optional, forward note, row C2) — `db/init.sql` only runs on an empty data directory.** Docker's
entrypoint ignores it once `pgdata` exists, so a schema change or a corrupted seed needs
`docker compose down -v`. Nothing in this commit says so; task 8's README run section is the natural
place, and it should be stated next to the one-command path because the reviewer will hit it first.

## Verdict

**BLOCK** — one required row failed (C4) and it is the only blocker: the app factory ships a global
JSON body parser with no error middleware, so a malformed body on the existing endpoint returns a
non-JSON page that, in the default run configuration of both the dev and the future containerized
path, carries a stack trace with absolute local filesystem paths. It is a one-line deletion or a
three-line handler, and the acceptance criteria of task 3 hold without the middleware at all.

Everything else in the claim survived attack: the compose service is real and healthy with the
documented healthcheck, mount and volume; `db/init.sql` provably creates and seeds on a clean data
directory and is idempotent on re-application; `npm run dev` serves `GET /v1/orders?status=paid` with
`HTTP 200` and exactly `{"orders":{}}`; all four gates are green and provably non-vacuous; the build
output runs; the committed amendments are English, path-clean, and consistent with D014 and D006
apart from the stale annotation block (F2).

Recommended next pass: one fresh review of the C4 fix only (re-run the four gates plus one malformed
body POST), not a full re-review of the task.

Decision-log rows checked: D001 (auth model — not contradicted; no auth code yet, auth is task 5),
D002 (one task at a time, one commit per task — held; the amendments are logged process changes),
D003 (repository with required merchantId — end state in task 6, this diff adds no scope-less data
path), D004 (validate both boundaries — no `as string` added; the snapshot cast belongs to
`d78eb51`), D005 (approved library set — no dependency added by this diff), D006 (local Postgres 16
via compose + `db/init.sql` assumption — implemented as written, E1/E2), D007 (status allowlist,
400/500 generic, details server-side only — nothing here contradicts it for the route; F1 is the one
response path outside it), D008 (domain invariants in code, `SELECT … FOR UPDATE` — not touched),
D009 (aggregates in Part 2 — not touched), D010 (offers catalog — not touched), D011 (CQRS-lite read
comment — the fixed route is task 7; this commit adds no read bypass beyond the mandatory snapshot),
D012 (folder structure — partially realised by design, `app.ts`/`server.ts` are not excluded),
D013 (XState in Part 2 — no dependency added), D014 (one-command isolated startup — compose carries
the db half and states the api half joins at task 4).