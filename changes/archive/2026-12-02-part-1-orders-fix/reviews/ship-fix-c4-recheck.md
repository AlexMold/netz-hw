# Ship gate — Fix C4 recheck (cycle 1), code-reviewer

reviewed: `694f2de` (fix range `39b50d0..694f2de`) |
reviewedBy: ship code-reviewer (same reviewer, fresh context, targeted C4/C5 recheck) |
cycle: 1 |
decisionLog checked: D001–D017 (load-bearing: D002, D007, D017) |
window: 2026-12-02 11:53Z–12:10Z |
recheckCondition: re-run C4 and C4-nv after any change to `src/db.ts` or
`tests/db.test.ts`; re-run C5 and L1 after any change to `README.md`, `BUGS.md`,
`changes/part-1-orders-fix/tasks.md` or `docs/decision-log.md`; re-run the full
C1–C8 row set after any change to `src/`, `tests/`, `package.json`, `tsconfig.json`,
`docker-compose.yml`, `Dockerfile`, `db/init.sql` or the three delta specs.

## Method

Read: `changes/part-1-orders-fix/reviews/ship-code-reviewer.md` (F1, O1–O4),
`changes/part-1-orders-fix/tasks.md` (`Fix C4 (ship cycle 1)` entry and the wording of
both checkpoints), `docs/decision-log.md` (D017 in full, D002, D007),
`changes/part-1-orders-fix/specs/tenant-auth/spec.md` (amended delta), `README.md`,
`BUGS.md`, `src/db.ts`, `src/middleware/auth.ts`, `src/app.ts`, `tests/db.test.ts`,
`tests/auth.test.ts`, `tests/bootstrap.test.ts`, `vitest.config.mts`, `tests/setup.ts`.

Ran on the current tree, in order: `npm run typecheck` (exit 0), `npm run lint`
(exit 0, 16 files, no diagnostics), `npm test`, `npm run build` (exit 0). Test suite:
6 files, 51 tests at `694f2de`, 52 at the tree head reached during this run (see
"Moving tree").

Non-vacuity probe for C4, read-only, no file written and no connection opened: a
one-shot `tsx -e` script importing the repo's `pool` and a bare `new Pool({connectionString})`
built the same way. Output: repo pool `listenerCount("error")` = 1, `emit("error")`
logged and returned; bare pool `listenerCount("error")` = 0, `emit("error")` threw
`y` synchronously. Same `pg@8.23.1` / `pg-pool@3.14.0` as the repo. Mutation of
`src/db.ts` was not performed: the tree must stay untouched for this gate, and the
probe reproduces exactly the state the test would meet without the listener.

Read-only stack probe: `GET /healthz` → 200. No container was started, stopped,
rebuilt or restarted; no data written. `docker` was not needed beyond that. No file
was edited except this report. No subagents.

## Moving tree (observed, not part of the fix range)

Two commits landed on the branch while this recheck ran, both outside
`39b50d0..694f2de`:

- `0397a8e` docs: strips harness metadata (one navigation footer from a peer report,
  tool session ids replaced with "annotation gate" provenance in `tasks.md` and
  `docs/decision-log.md`). Documentation only; no active decision row changes meaning.
- `1bf0809` test: adds a positive-trim test to `tests/auth.test.ts` (9 lines) after a
  peer note. This is a `tests/` change outside the fix list, so it triggers the
  full-row re-run condition above. That full run was not performed in this cycle
  (mandate: C4/C5 over the fix diff); the four gates were re-run on the tree head and
  are green (6 files, 52 tests).

Consequence for the counts below: the fix commit adds the 51st test and the tree head
has 52. The doc drift reported under C5 is present in both states.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| C4 | F1 closed — idle pool error handled | `src/db.ts` subscribes to the pool `error` event, logs message-only, keeps serving | required | evaluated | PASS — `src/db.ts:13-17` registers `pool.on("error", …)` once at module scope, before any query can run; the log call is `console.error("idle pg client error", err.message)` — no error object, no client, no stack. The 4-line comment names the mechanism (pg-pool re-emits, EventEmitter throws) and the triggers (db restart, sleep/resume, admin terminate). No other `console` call site in `src/` logs more than a message (`src/app.ts:37`, `src/routes/orders.ts:24`, `:40`, `src/db.ts:16`) |
| C4-nv | Regression test is non-vacuous | `tests/db.test.ts` fails without the listener and pins the exact log call | required | evaluated | PASS — the test emits the event on the shared pool, asserts `not.toThrow()`, then asserts `toHaveBeenCalledWith("idle pg client error", "idle client terminated")`. Probe: a pool built the same way with no listener throws on `emit("error")`, so removing the subscription fails the first assertion; changing the message or dropping `err.message` fails the second. The shared pool has exactly one `error` listener, ours — `pg-pool` attaches its idle listener to the client, not the pool, so nothing else can absorb the event |
| C5 | Doc/tree agreement over the fix diff | every claim the fix touches or invalidates is backed by the tree | required | **evaluated — failed** | FAIL — the fix adds a test and leaves both test-count claims at the old number: `README.md:150` ("tests/ Vitest + supertest (50 tests)") and `BUGS.md:95` ("`npm test` — 50 tests across auth, bootstrap guards, app error handling, repository, and route"). Tree: 51 at `694f2de`, 52 at the current head. The BUGS enumeration also omits the new pool-error test. The narrowed README log claim and the pool-ceiling paragraph are correct (O1, W1 below); this is the one claim the fix regressed, and the previous gate had verified it at 50/50. See F2 |
| C5-r | Fix-diff scope and content | the commit touches only declared files and carries no junk | required | evaluated | PASS — `694f2de` changes `src/db.ts` (+7), `tests/db.test.ts` (new, 14), `README.md` (8), `docs/decision-log.md` (+1 row), `tasks.md` (+8/-1), the `tenant-auth` delta, plus four peer ship reports; every path is in the `Fix C4` `Files:` list or is a review artifact. No `dist`, `coverage`, `.env`, secret, absolute path or username added |
| L1 | Repo language rule | committed prose is English | required | **evaluated — failed** | FAIL — `changes/part-1-orders-fix/tasks.md:36` records the first checkpoint approval with a quoted Russian word (the "go ahead" reply). It is the only Cyrillic text under `git ls-files` (full-tree scan), and it is a hard rule for this shared repo, not a style preference: the line is in the same record a reviewer reads to see how the gate was met. See F3 |
| O1 | README log-hygiene claim narrowed | client half asserted, server half stated as enforced, limitation recorded | optional | evaluated | PASS — `README.md:68-71` now reads "Error responses never carry stack traces, SQL, or row values; logs are message-only by design (a driver message can still embed a SQL fragment — recorded limitation)". Both halves match the code: bodies are built from the `known`/`generic` maps only, and every server-side log passes `err.message`/a fixed string |
| O2 | D017 records the shipped error contract | status mapping and pool behavior match `src/` | optional | evaluated | PASS — D017 lists 400 (parse/encoding/aborted), 413, 415, 401 and the message-only pool path; `src/app.ts:19-26` has exactly those five keys plus the 4xx fallback, and `src/db.ts` matches the pool clause. One wording nit, not a mismatch: "encoding" appears in both the 400 group (decompression failure arrives with status 400 and no type) and the 415 group (`encoding.unsupported`); a future edit could say "decompression" for the 400 case |
| O3 | Checkpoint lines ticked with approvals recorded | both boxes `[x]` with provenance | optional | evaluated | PASS — `tasks.md:36` and `:76` are `[x]` and each carries a dated approval note (after the tasks 1–4 and 5–7 summaries). The notes are consistent with D002 (human checkpoint between task groups). The conversation itself is not verifiable from the repo; this row checks that the record now claims what the user states happened, not that the claim is independently provable |
| O4 | `tenant-auth` delta describes shipped auth | each amended clause holds in `src/` and is pinned | optional | evaluated | PASS — clause by clause: `exp` required and numeric (`src/middleware/auth.ts:47`, pinned by `tests/auth.test.ts:145`, `:151`); secret ≥32 fail-fast at import (`src/middleware/auth.ts:20-22`, pinned by `tests/bootstrap.test.ts:22-33`); `merchantId` trimmed and whitespace-only rejected (`:44-48`, pinned by `:142` and the positive case `:70`); `subscriberId` trimmed, non-string dropped (`:51-54`); Bearer scheme case-insensitive (`:31`, pinned by `:83`); HS256 pinned (`:38-40`); one identical `{error:"unauthorized"}` on every branch (`:34`, `:45`, `:57`); handler never runs (`tests/auth.test.ts:46`). The new "weak secret" scenario is shipped and pinned |
| W1 | Pool ceiling documented | README states the pool size and that it is a ceiling, not a tuned value | optional | evaluated | PASS — `README.md:129-131` under Key Decisions: driver default, max 10, "a concurrency ceiling, not a tuned value". `pg-pool@3.14.0` sets `max` to 10 when no option is passed, and `src/db.ts` passes only `connectionString` |
| T1 | Gates | typecheck, lint, test, build | required | evaluated | PASS — all four exit 0; 51/51 at `694f2de`, 52/52 at the tree head; `dist/` stays ignored and unstaged |
| C8 | Decision-log consistency after the fix | no active row contradicted | required | evaluated | PASS — D017 is additive and consistent with D007 (D007's 400/500 core is extended, not replaced, and the "details server-side only" clause holds); D002 still describes the checkpoint model the ticked lines now reference; D004/D016 untouched; D012 still marked superseded. The `0397a8e` provenance rewording changes attribution text only |
| C4-rec | Fix-entry record state | the `Fix C4` box reflects reality | optional | evaluated | PASS (informational) — `tasks.md:88-90` adds the fix entry as `- [ ]`. That is honest while this gate is open; tick it in the same commit that closes C5 and L1 |

## Findings

### F2 — required, C5: both test-count claims are stale after the fix added a test

`README.md:150` and `BUGS.md:95` state 50 tests. `vitest run` reports 51 at the fix
commit and 52 at the tree head (the extra test is the peer's positive-trim case in
`tests/auth.test.ts`, not part of this fix). `BUGS.md:95` additionally enumerates the
suite as "auth, bootstrap guards, app error handling, repository, and route" — the new
`tests/db.test.ts` (pool idle-error) is not in that list.

Why this is required rather than cosmetic: the previous gate verified this exact claim
("50 tests", 50/50) as evidence that the record matches the tree, and the fix
invalidated it without touching either line, although it edited `README.md` in a
different section. A reviewer who runs `npm test` first sees a number the docs
contradict.

Smallest fix: `README.md:150` → 52 (or drop the count from the layout line), and
`BUGS.md:95` → 52 with the pool test named in the enumeration. If more test commits
land before converge, state the count as "the suite green" instead of a number.

### F3 — required, L1: a Russian word in the committed checkpoint record

`changes/part-1-orders-fix/tasks.md:36` quotes the approval reply in Russian. Repo rule
(every committed word in English) and the external audience both apply; it is the only
non-English string in the tree.

Smallest fix: replace the quotation with the English equivalent quoted as the user's
reply, or drop the quotation and keep "approved by the user in conversation
2026-12-02 after the checkpoint summary". The second checkpoint line (`:76`, "yes") is
already in that shape.

## Merge-readiness of the deltas (updated)

| Delta | Requirement | Shipped? | Note for converge |
|---|---|---|---|
| tenant-auth | JWT authentication middleware + all amended clauses | yes | O4 closed: delta and code agree on `exp`, 32-char secret, trimmed ids, case-insensitive Bearer, HS256 pin, single generic 401, handler never runs. Merge as written, as a new `specs/tenant-auth/spec.md` |
| tenant-auth | Scenario: valid token / rejected token / weak secret | yes | every clause pinned by `tests/auth.test.ts` and `tests/bootstrap.test.ts` |
| tenant-auth | Trusted scope only | yes | unchanged by this fix |
| orders-api | Tenant-scoped listing, validation, repository guard, generic 500, row validation, empty result | yes | the F1 boundary is now closed in code: an idle-connection loss is logged and the purged client is replaced on the next query (`pg-pool` removes it before emitting). D017 records it, so the merged spec can reference D017 instead of adding a connection-lifecycle requirement |
| health | Liveness `/healthz`, no auth, no data, no DB; data routes stay 401 | yes | unchanged by this fix |
| — | Error-contract surface | yes | now in D017; the merged specs can cite it |

## Decision-log rows checked

D001–D017. Checked against the fix diff in detail: D002 (checkpoint approvals, now
ticked), D007 (400/500 core that D017 extends without contradicting),
D017 (new row: mapping and pool clause match `src/app.ts` and `src/db.ts`).
No active row is contradicted by the fix.

## Verdict

**BLOCK** — the code fix is correct and the gate that blocked is closed: C4 and C4-nv
pass, the listener is real, pinned, non-vacuous, and message-only; O1–O4 and W1 are all
closed; gates are green (typecheck, lint, 52/52 tests, build) and the deltas now
describe shipped behavior. Two required rows fail, both record-only and both introduced
by this fix commit: F2 (test-count claims still say 50, with the new pool test missing
from the BUGS enumeration) and F3 (one Russian word in the checkpoint record). Both are
one commit of doc edits; no code, test or spec change is needed.

After F2 and F3 land: re-check C5 and L1 only. C4 stays closed unless `src/db.ts` or
`tests/db.test.ts` changes, and the merge-readiness table above holds as written.