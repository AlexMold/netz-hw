# Task 8 — adversarial review of BUGS.md + README (docs)

reviewed: `54cbd67` (range `875f89e..54cbd67`) |
reviewedBy: adversarial (1 fresh context) |
decisionLog: D001, D003, D004, D005, D006, D007, D011, D012, D013, D014, D015, D016 |
window: 2026-12-02 11:42Z–12:20Z |
recheckCondition: re-run C2-6 and C7-1..C7-5 after any edit to `BUGS.md`,
`README.md`, or `changes/part-1-orders-fix/tasks.md`; re-run C2-7/C2-8 after any change
to `docker-compose.yml`, `src/scripts/mint-token.ts`, `package.json` or `.env.example`.

## Method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`
(task 8, the task 5/6/7 carries, both checkpoints), the three delta specs, `BUGS.md`,
`README.md`, `docs/decision-log.md` (D001–D016), plus the code and tests the two documents
make claims about: `src/app.ts`, `src/validation.ts`, `src/routes/orders.ts`,
`src/repositories/orders.ts`, `src/scripts/mint-token.ts`, `Dockerfile`,
`docker-compose.yml`, `db/init.sql`, `.env.example`, and all five test files.

Ran: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; `npm ci --dry-run`;
live probes against the already-running compose stack (read-only: `/healthz`, unauth
`/v1/orders`, the README in-container mint snippet verbatim, then scoped reads); `psql`
`SELECT` on the seeded table; the local-dev path (`npm run dev` on an alternate port,
`npm run token`) started and stopped again. The stack was left as found (api and db
`healthy`, no rebuild, no `down`, no data written). No file was edited except this report.
No subagents.

Not run: a clean-clone `docker compose up --build` (would require recreating the shared
stack; the running image is built from the same source tree and the diff is markdown only);
mutation probes (repo tree must stay untouched — see limits).

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| C1-1 | Diff scope | nothing outside task 8 | required | evaluated | PASS — `git show --numstat 54cbd67`: `BUGS.md` +102, `README.md` +152, nothing else; task 8 `Files:` lists exactly those two |
| C2-1 | BUGS 1 — injection | claimed code + pinning test exist and assert it | required | evaluated | PASS — `src/validation.ts:4-15` (allowlist), `src/repositories/orders.ts:26-29` (`$1`/`$2`, static SQL); `tests/orders-route.test.ts:76-84` (400 + `not.toHaveBeenCalled`), `tests/orders-repo.test.ts:27-41` (payload bound as a value); the `log_statement=all` evidence BUGS cites is in `reviews/task-7-security-auditor.md` S2 |
| C2-2 | BUGS 2 — missing `await` | claimed code + pinning test exist and assert it | required | evaluated | PASS — `src/routes/orders.ts:20` awaits; `tests/orders-route.test.ts:34-42` asserts `200` with `body.orders` equal to the rows, which an unawaited Promise cannot satisfy (`orderRowsSchema.safeParse` on a Promise fails → 500) |
| C2-3 | BUGS 3 — tenant filter | claimed code + pinning tests exist and assert it | required | evaluated | PASS — scope only from claims (`src/routes/orders.ts:19`), type+runtime guard (`src/repositories/orders.ts:5-24`); `tests/auth.test.ts:50-59`, `tests/orders-repo.test.ts:62-77` (`@ts-expect-error` + runtime throw), `tests/orders-route.test.ts:53-60` (client `merchantId` ignored); live re-check: m-1 token → `o-1` only, m-1 pending → `o-2` |
| C2-4 | BUGS 4 — unvalidated input | "five 400-variant tests, each asserting no repository call" | required | evaluated | PASS — `tests/orders-route.test.ts:76,85,93,101,109`; all five assert `listOrdersMock` not called, matching the five variants named |
| C2-5 | BUGS 5 — unhandled rejection | claimed code + pinning test exist; crash/restart evidence exists | required | evaluated | PASS — try/catch at `src/routes/orders.ts:17-45`; `tests/orders-route.test.ts:123-138` asserts generic 500, no internals, message-only log shape; the crash + `restart: unless-stopped` recovery BUGS cites is recorded in `reviews/task-6-security-auditor.md` ("Known accepted state") |
| C2-6 | BUGS 6 — unvalidated DB output | "four malformed-row tests …, **each asserting no data leaks**" | required | evaluated | FAIL — `tests/orders-route.test.ts:163-171` (empty id) asserts only `res.status === 500`; it does not assert the body or the absence of row data. The other three back the sentence: text excludes `o-1` (140-150), exact generic body (152-161), text excludes `12.5` (173-183). So "each" is false for one of four |
| C2-7 | README — Docker path | run commands work as written | required | evaluated | PASS — stack `healthy`; `/healthz` → `{"status":"ok"}` 200; the README mint snippet run verbatim inside the api container returned a token (`require('jose')` resolves on node:22); m-1 `status=paid` → `o-1`, `status=pending` → `o-2`, unauth → 401, `status=shipped` → 400 |
| C2-8 | README — local dev path | run commands work as written | required | evaluated | PASS — `npm ci --dry-run` clean (lockfile in sync); `cp .env.example .env` present locally; `PORT=3100 npm run dev` served `/healthz` 200 and a scoped `o-1` for a token from `npm run token -- --merchant m-1 --subscriber s-1`; process stopped, port free |
| C2-9 | Key Decisions | ≥3, each with tradeoffs | required | evaluated | PASS — five entries, each with an explicit `Tradeoff:` clause |
| C2-10 | Assumptions section | honest about what is real | required | evaluated | PASS — status enum, `db/init.sql` stand-in, dev placeholder secret, no pagination, liveness-only `/healthz` all match the tree and the decision log; see C7-4 for one wording risk |
| C2-11 | Seed rows claim | `o-1`/`o-2` under m-1, `o-3` under m-2, statuses as written | required | evaluated | PASS — `psql` on the seeded db returns exactly `o-1 m-1 1200 paid`, `o-2 m-1 3400 pending`, `o-3 m-2 9900 paid` |
| C3 | Correctness of changed code | n/a — no runtime code in the diff | notApplicable | notApplicable | — |
| C4 | Error handling of changed code | n/a — no runtime code in the diff | notApplicable | notApplicable | — |
| C5-1 | Claimed test count | "50 tests" | required | evaluated | PASS — `vitest run`: 50 passed across 5 files |
| C5-2 | Error contract table incl. 413/415 | matches code and tests | required | evaluated | PASS — `src/app.ts:17-34`; `tests/app.test.ts` 413 (26), 415 charset (36), 415 encoding (57); live 400 and 401 match the table |
| C5-3 | Committed junk | none | required | evaluated | PASS — diff is two markdown files, no artifacts, no generated output |
| C5-4 | Repo layout vs tree | listed paths exist unless labelled | required | evaluated | PASS — every unlabelled path (`src/*`, `tests/`, `db/init.sql`, `changes/`, `docs/`) exists; `specs/` is annotated "merged at converge" and no artifact in the repo claims converge ran, so the label is forward-looking, not a lie. The two residual imprecisions are C7-2 |
| C7-1 | README Status | "Part 1 complete … every task reviewed in fresh contexts" | optional | evaluated | FAIL — at `54cbd67` `reviews/` holds reports for tasks 1–7 only, task 8 is still `[ ]` in `tasks.md`, and both checkpoints are unticked. The sentence becomes true once this gate's report lands, but it is written ahead of its own gate and ahead of converge |
| C7-2 | Layout entries | `docs/ decision log, ADRs`; minter | optional | evaluated | FAIL — `docs/` contains `decision-log.md` only, there is no ADR file anywhere in the tree, and `src/scripts/` (`mint-token.ts`) is missing from the layout while the README tells the reader to use it |
| C7-3 | Key Decision 3 evidence | "parse cost … measured sub-ms, see tasks.md Evidence" | optional | evaluated | FAIL — the cited evidence is whole-request latency (p50 0.84 ms, p95 1.36 ms, n=200 sequential, single client); the zod parse cost was never isolated, and the route tests mock the repository, so no such number exists |
| C7-4 | "simulated concurrent requests" | names an artifact that exists | optional | evaluated | FAIL — no concurrency simulation exists in the repo; `reviews/task-7-webperf-auditor.md` states the only probe was sequential and single-client. Read as premise-disclaimer the sentence is defensible; as written it can be read as performed work |
| C7-5 | Key Decision 2 citation | cites a current decision | optional | evaluated | FAIL — cites `D012`, which the log shows as "superseded by D015"; the clause cited (dependency rule) is exactly what D015 kept, so citing `D015` (with D003) would be accurate |
| C8-1 | KD1 vs D001 | summary matches the log | required | evaluated | PASS — HS256, required `merchantId`, optional `subscriberId` as Part 2 headroom, deferred iss/aud noted as recorded |
| C8-2 | KD2 vs D003/D012/D015 | no contradiction with an active row | required | evaluated | PASS — structural requirement (type + runtime guard) is D003; the inward dependency rule is what D015 retains; stale citation only, see C7-5 |
| C8-3 | KD3 vs D004/D007 | summary matches the log | required | evaluated | PASS — allowlist values, response row shape, fail-closed 500 with server-side detail all match D007 and D004 |
| C8-4 | KD4 vs D014 | summary matches the log | required | evaluated | PASS — one command, db + api, mise rejected, `Dockerfile` prod-deps-only + `USER node` + `NODE_ENV=production` |
| C8-5 | KD5 vs D011 | summary matches the log | required | evaluated | PASS — reads route → repository, first-implementation simplification, and the required code comment is present at `src/routes/orders.ts:9-10` |
| C8-6 | `/healthz`, `init.sql` statements vs D016/D006 | no contradiction | required | evaluated | PASS — liveness-only with readiness deferred matches D016; stand-in schema replaced by Part 2 migrations matches D006 |
| S1 | Secrets | no real secrets; placeholders documented as such | required | evaluated | PASS — `JWT_SECRET`/`POSTGRES_PASSWORD` are literals labelled placeholders in `.env.example`, `docker-compose.yml` and README; the diff contains no key material |
| S4 | PII, private paths, language, brief text | none | required | evaluated | PASS — ASCII English throughout; no local filesystem paths, usernames or external folder references; the only code quotes are the repo's own first commit (`d78eb51`) and its own tests |
| T1 | Gates | typecheck, lint, test, build | required | evaluated | PASS — all four exit 0; 50/50 tests |
| T2 | Correctness (code) | n/a | notApplicable | notApplicable | — |
| T3 | Edge cases (code) | n/a | notApplicable | notApplicable | — |
| T4 | Error handling (code) | n/a | notApplicable | notApplicable | — |
| T5 | Performance (code) | n/a — no perf claim in the diff beyond C7-3 | notApplicable | notApplicable | — |
| T6 | Test quality | n/a except where a doc claim about a test is false | notApplicable | notApplicable | — see C2-6, the only such claim found |
| W1 | UI structure | n/a — no UI | notApplicable | notApplicable | — |
| W2 | UI states | n/a — no UI | notApplicable | notApplicable | — |
| W3 | Accessibility | n/a — no UI | notApplicable | notApplicable | — |
| W4 | Responsiveness | n/a — no UI | notApplicable | notApplicable | — |
| W5 | UI performance | n/a — no UI | notApplicable | notApplicable | — |
| W6 | UI test coverage | n/a — no UI | notApplicable | notApplicable | — |

## Limits

- No clean-clone rebuild: the shared stack was left running. The image predates the docs
  commit and the diff adds no code, so the run-command evidence carries over, but a truly
  cold `docker compose up --build` was not re-executed.
- No mutation probes: the repo tree must not be edited. C2-2's pinning is derived from the
  code (`orderRowsSchema` on a Promise) plus the task-7 mutation record, not re-proved here.
- The crash-and-restart claim (BUGS 5) was read from `reviews/task-6-security-auditor.md`,
  not re-triggered; re-triggering it would perturb the shared stack.
- C7-3 was checked against `tasks.md` Evidence only; no latency measurement was re-run.

## Verdict

**BLOCK** — one required row fails.

1. **C2-6 (required, blocks).** `BUGS.md:90` says the four malformed-row tests "each
   assert no data leaks". Three do; `tests/orders-route.test.ts:163-171` (empty id)
   asserts only the status code. Either soften the sentence to what the tests hold, or
   state which of the four carry the body assertion. Doc-side edit only — adding an
   assertion to that test would sit outside task 8's `Files:` list.
2. C7-1 (optional). `README.md:150` claims "every task reviewed in fresh contexts" before
   its own gate and before converge. Rewrite as "tasks 1–7 reviewed; task 8 under review",
   or update it in the converge commit along with the two checkpoints.
3. C7-2 (optional). `README.md:145` lists "ADRs" under `docs/` and the layout omits
   `src/scripts/`. Drop the ADR entry (or mark it planned) and add the minter.
4. C7-3 (optional). `README.md:95` attributes "sub-ms" to the parse cost; the measured
   number is whole-request latency. Say "request latency p95 1.36 ms, see tasks.md
   Evidence" instead.
5. C7-4 (optional). `README.md:115` "simulated concurrent requests" names an artifact
   that does not exist and that the repo's own perf record contradicts. One clause makes
   the counterfactual explicit.
6. C7-5 (optional). `README.md:86` cites `D012`, superseded by `D015`. Cite `D015`.

Items 2–6 are wording-level and can land in the same edit as item 1. Because the single
required failure is a claim-accuracy defect in the document whose purpose is defensible
claims, a fresh one-row recheck (C2-6) is recommended after the fix — no full re-review.

Judgement on the one item the brief flagged for judgement: `specs/ … (merged at converge)`
is a forward-looking label, not a lie — it is annotated with its own condition, no artifact
claims converge ran, and the delta specs deliberately live under the change directory.