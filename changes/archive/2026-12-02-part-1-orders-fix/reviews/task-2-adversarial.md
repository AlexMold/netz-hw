# Task 2 — adversarial review

reviewed: `97ad65c` (range `d78eb51..97ad65c`, 15 files, +4228/−0) | reviewedBy: adversarial (1 fresh context) | decisionLog: D001, D002, D003, D004, D005, D006, D007, D008, D009, D010, D011, D012, D013 | window: 2026-12-02 09:59Z–10:08Z | recheckCondition: diff changed / gates re-run / spec amended

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`, both delta specs
(`specs/tenant-auth/spec.md`, `specs/orders-api/spec.md`), `CONTEXT.md`, `AGENTS.md`, `docs/decision-log.md`
(D001–D013). No living `specs/` directory exists yet; both capabilities are new in this change, so every row was
judged against the delta specs and the task claim.

Bias applied: disprove. The claim was attacked on four fronts — (1) are the acceptance criteria actually evidenced
in code and not only in the commit message, (2) do the gates really run and really fail when they should, (3) does
the scaffolding hold for the tasks that come next (4–6), (4) do the governance documents leak anything.

Executed (not run: no dev server started, per review rules):
`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm audit`, `npm audit --json`, `npm ls`,
`npm ls --all`, `npm ci --dry-run`, `npm install --dry-run`, `npx biome --version`.

Gate probes (temporary files written inside the repo and deleted immediately; `git status` clean afterwards):

- `src/__bad_tmp.ts` with `const x: number = "s"` → `npm run typecheck` exit 1 with `TS2322` (typecheck is not vacuous).
- `tests/__probe_tmp.ts` with a bare `debugger` → `npm run lint` exit 1, `lint/suspicious/noDebugger`, "Checked 3 files" (lint covers `tests/`, not just `src/`).
- `npx tsx --env-file=.env.probe -e ...` → variable loaded (the `--env-file` flag in the `dev` script is forwarded by tsx, not silently dropped).

`src/routes/orders.ts` is the `d78eb51` snapshot and is not part of this diff; its defects are task 1's deliverable
and the `useTemplate` info in lint output is expected, not a finding.

## Rubric 1 — code-reviewer

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| C1 | diff surface | touches only spec tasks and Discovered Tasks | evaluated | pass — 15 files, all within task 2's declared set or its stated staging clause; `package-lock.json` and `tests/.gitkeep` are consequences of the task text but missing from its `Files:` line (F7, record-only); Discovered Tasks empty |
| C2 | acceptance criteria | each has evidence in code (file/path) | evaluated | pass — `package.json` (5 scripts), `tsconfig.json` (`strict`, `nodenext`, `rootDir "."`), `src/db.ts` (pool + throw), `.env.example` (both placeholders), `.gitignore` (coverage/tsbuildinfo) all present and exercised below |
| C3 | type escapes | no `any`/casts at trust boundaries | evaluated | pass — `process.env.DATABASE_URL` is narrowed by an `if`, no cast, no `any`, no `as` in the diff |
| C4 | new failure paths | handled or explicitly rethrown | evaluated | pass — the only new failure path is the missing-`DATABASE_URL` throw, with a message naming the variable and no value echoed |
| C5 | committed junk | no TODO/FIXME/debug leftovers | evaluated | pass — no `TODO`/`FIXME`/`XXX`/`HACK`/`debugger`/`console.*` added; grep hits are inside the task-1 review report describing those patterns |
| C6 | size / duplication | no >30-line copy-paste, no >200-line function | optional | pass — `src/db.ts` is 10 lines, one shared pool, no duplication |
| C7 | naming | names do not lie | optional | pass with finding F1 — identifiers are honest; one comment asserts a repository invariant that does not exist yet |
| C8 | active decisions | nothing contradicts D001–D013 | evaluated | pass — D005 library set matches what is installed (express not listed there, F6 record-only); D012's structure is partially realised by design (tasks 4–5 add the rest); D003/D004 bind the end state, not the pool |

## Rubric 2 — security-auditor

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| S1 | secrets | no keys/tokens/secrets in the diff | evaluated | pass — `.env.example` carries `postgres:postgres@localhost/zenith` and `change-me-dev-only`, both placeholders; no `.env` in the tree; `.env`/`.env.*` ignored with `!.env.example` negation verified via `git check-ignore -v` |
| S2 | SQL/shell/URL sinks | parameterized or allowlisted | evaluated | pass — the diff adds no sink; `src/db.ts` forwards an env value into `new Pool`, not user input |
| S3 | authorization | new data/permissions checks | notApplicable | no endpoint or tenant-scoped query lands in this diff; the pool is unscoped infrastructure by design and the scope guard is task 5 (D003) |
| S4 | PII / logs / third parties | nothing sensitive emitted | evaluated | pass — no logging statements, no outbound calls, the error message names the variable only |
| S5 | dependencies | version pinning + CVE check | evaluated | pass with findings F5 — 13 direct deps, all resolved from `registry.npmjs.org` (239 entries, no `file:`/link/private hosts), `npm audit` 0 vulnerabilities across all severities, `npm ci --dry-run` exit 0 |
| S6 | file/network surfaces | validated, or none exist | notApplicable | no upload, path handling, or network surface is introduced |

## Rubric 3 — test-engineer

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| T1 | gates | full run green (tests, lint, typecheck, build) | evaluated | pass — `typecheck` 0, `lint` 0 (1 info, the mandated snapshot), `test` 0 (no test files, `--passWithNoTests`), `build` 0; non-vacuity proven by the probes above |
| T2 | new behavior | covered by a test from the Testing Strategy | notApplicable | the strategy states tasks 1–3 carry no unit tests by design (git evidence, gates, docker + curl); the consequence is recorded as F2 |
| T3 | assertion target | asserts the spec criterion, not internals | notApplicable | no tests in this task |
| T4 | edge cases | empty/boundary/failure paths tested | notApplicable | same as T2; the one new branch (unset env) is untested, see F2 |
| T5 | existing tests | nobody's suite tweaked to pass | notApplicable | the repo has no test suite before or after this commit |
| T6 | fixtures | no order/network/clock dependence | notApplicable | no fixtures exist |

## Rubric 4 — web-performance-auditor

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| W1 | applicability | is this a UI change | evaluated | no — build tooling, one server module, and governance docs; no client bundle, no route, no rendering |
| W2 | measurand | LCP/INP/CLS named for the changed route | notApplicable | follows W1 |
| W3 | indication | tool/device/window/delta recorded | notApplicable | follows W1 |
| W4 | critical path | no unbounded deps, lazy-load as specified | notApplicable | follows W1; the spec defers Playwright and the UI to Part 2 |
| W5 | layout thrash | no forced reflow in loops | notApplicable | no UI code touched |
| W6 | a11y | no a11y regressions in touched UI | notApplicable | no UI code touched |

## Governance artifacts (privacy, language, hygiene)

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| P1 | privacy | no brief text, absolute paths, local usernames, personal data, secrets | evaluated | pass with F8 note — no absolute paths, no home directories, no sibling-folder references, no brief wording quoted; the only identifier is the public remote `github.com/AlexMold/netz-hw` in `AGENTS.md`, which is the repository the reviewer already has |
| P2 | language | everything committed is English | evaluated | pass — codepoint scan (`\x{0400}-\x{04FF}`) over every committed text file: zero Cyrillic; non-ASCII is limited to em dashes and arrows |
| P3 | hygiene | no generated/local artifacts committed | evaluated | pass — `dist/`, `node_modules/`, `CONTEXT.local.md` are ignored and untracked; `.gitkeep` is intentional; commit author/committer is a GitHub noreply address |

## Evidence rows

| ID | subject | criterion | state | result |
|----|---------|-----------|-------|--------|
| E1 | build output | emits and is not tracked | evaluated | `dist/src/db.js`, `dist/src/routes/orders.js` produced; `dist/` ignored, nothing staged |
| E2 | install reproducibility | lockfile matches manifest | evaluated | `package-lock.json` v3, 240 entries, `npm ls --all` exit 0, `npm ci --dry-run` exit 0 |
| E3 | tree cleanliness | probes left nothing behind | evaluated | `git status --porcelain` empty after every probe |
| E4 | tsx flags | `--env-file` is honored by the `dev` runner | evaluated | probe env file loaded the variable; a missing `.env` makes node exit with `.env: not found` before the app starts |

## Findings

**F1 (optional, row C7) — the `src/db.ts` comment states an invariant the tree does not satisfy.** It reads "every
query goes through the repository layer (see `src/repositories`), never through raw SQL in routes" while
`src/repositories` does not exist and `src/routes/orders.ts` does exactly the forbidden thing. The sentence is true
of the end state and false of HEAD. Recommend future tense ("queries will go through…") or moving the sentence to
`src/repositories/orders.ts` in task 5. Not blocking: the raw-SQL route is the mandated snapshot.

**F2 (optional, rows T2/T4) — the one new branch is untested, and the test environment has no env bootstrap.** The
`if (!connectionString) throw` branch has no test, which the Testing Strategy allows for tasks 1–3. The forward risk
is real: `src/db.ts` throws at module import, and neither `vitest` nor `npm test` loads `.env`, so the first supertest
suite in task 6 will fail at import unless a setup file sets `DATABASE_URL` or the pool becomes lazy. Decide this in
task 3 or 4 rather than at task 6; a three-line test for the guard would also close T2 cheaply.

**F3 (optional, rows C2/E4) — `npm run dev` cannot run today.** It targets `src/server.ts` (absent until task 3) and
requires a gitignored `.env`, which node treats as mandatory (`--env-file` fails hard when the file is missing).
Both are declared task 3 work, and the flag forwarding itself is verified, so this is a naming-forward-reference
note only: task 3's acceptance ("`npm run dev` serves") must land the entrypoint and the `.env` copy step together,
or the first smoke test will fail on a fresh clone for the wrong reason.

**F4 (optional, row C6) — the build has no separation between app and test sources.** `tsc --noEmit false` compiles
everything in `include` (`src` + `tests`) into `dist/src/**` and, once tests exist, `dist/tests/**`. Harmless now
(there are no tests), but at task 4 the "production" build starts carrying test code and devDependency imports.
Recommend a `tsconfig.build.json` excluding `tests` before or with task 4.

**F5 (optional, row S5) — dependency ranges are carets; reproducibility rests entirely on the committed lockfile.**
That is normal npm practice and `npm ci` is exact, but any CI step that runs `npm install` against a stale lock can
drift to a new minor. Worth one line in `README.md` at task 7 stating that CI must use `npm ci`.

**F6 (record-only, row C8/D005) — D005's approved library list omits `express` (and the `@types/*` pair), which
`package.json` adds.** Not a contradiction: express is given by the baseline snippet. Naming it in the log during
converge would keep the row a complete record of the stack.

**F7 (record-only, row C1) — `package-lock.json` and `tests/.gitkeep` are not in task 2's `Files:` line** although
both are required by its own acceptance text (`npm install succeeds`, `biome lint src tests`). Suggest amending the
task line at converge, so a later reader does not conclude the commit exceeded its scope.

**F8 (record-only, row P1) — the `AGENTS.md` Git section names the remote `github.com/AlexMold/netz-hw`.** It is the
public repository handle, not a local username, and the reviewer already has the remote; no action needed. Noted so
the row is not silently waved through.

## Verdict

**DEGRADE** — zero required rows failed, zero required rows were skipped silently. Every such row is `evaluated` with
a pass, or explicitly `notApplicable` with the reason. The scaffold is honest: five scripts, strict TS with
`rootDir "."`, Biome defaults, a fail-fast pool, placeholder-only env, and gates proven non-vacuous by probes.
The six optional findings are forward risks (test env bootstrap, build/test separation, `dev` entrypoint), one
comment-truthfulness nit, and two record-only log/task-line gaps; none of them justifies blocking task 3.

Recommended next pass: none for this task. Re-run the gate checks after task 3 lands, and carry F2 and F4 into the
task 4 review.

Decision-log rows checked: D001 (auth model — not contradicted; no auth code yet), D002 (one task at a time — single
commit, task scope respected), D003 (repository with required merchantId — end state in task 5, pool is
infrastructure, no scope-less query path added), D004 (validate both boundaries, never `as string` — no cast added
in this diff; the snapshot's `as string` belongs to `d78eb51`), D005 (library set — jose/zod/pg/Biome/Vitest/supertest/tsx
all installed, express not listed, F6), D006 (local Postgres 16 + `db/init.sql` — task 3, no contradiction), D007
(status allowlist and 400/500 contract — task 6, nothing added contradicts it), D008–D011 (Part 2 domain design,
CQRS-lite: no reads bypass a service yet, D011's required comment is task 6), D012 (folder structure — partially
realised by design, task 2 creates `src/db.ts` only), D013 (XState v5, Part 2 — no dependency added, no contradiction).