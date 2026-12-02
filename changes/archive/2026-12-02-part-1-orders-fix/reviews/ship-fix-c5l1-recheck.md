# Ship gate — Fix C5/L1 recheck (cycle 2), code-reviewer

reviewed: `7587d05` (fix range `1bf0809..7587d05`) |
reviewedBy: ship code-reviewer (same gate, fresh context, narrow record-only recheck) |
cycle: 2 |
decisionLog checked: none reopened; D017, D002, D007 re-read for consistency |
window: 2026-12-02 11:57Z–12:05Z |
recheckCondition: re-run C5 and L1 after any change to `README.md`, `BUGS.md`,
`changes/part-1-orders-fix/tasks.md`, `docs/decision-log.md` or a review artifact; C4 and
C4-nv reopen on any change to `src/db.ts` or `tests/db.test.ts`; re-run the full C1–C8 row
set after any change to `src/`, `tests/`, `package.json`, `tsconfig.json`,
`vitest.config.mts`, `docker-compose.yml`, `Dockerfile`, `db/init.sql` or the three delta
specs.

## Method

Read: `changes/part-1-orders-fix/reviews/ship-fix-c4-recheck.md` (F2, F3 and its
recheckCondition), `changes/part-1-orders-fix/tasks.md` (both checkpoint lines, the
`Fix C4` entry and its ship-note addendum), `README.md` layout and Key Decisions,
`BUGS.md` verification summary, `changes/part-1-orders-fix/specs/tenant-auth/spec.md`
(trimmed-id clause), `docs/decision-log.md` (D017).

Ran on the tree head, read-only: `git diff 1bf0809..7587d05`, `git show --stat 1bf0809`,
`git log 694f2de..7587d05 -- src/db.ts tests/db.test.ts`, `git diff 694f2de..7587d05 --
src/ tests/`, `git grep -P '[\x{0400}-\x{04FF}]'` over the tracked tree plus a perl sweep
over `git ls-files`, then `npm run typecheck`, `npm run lint`, `npx vitest run --reporter=verbose`,
`npm run build` — each exit code captured directly, all 0.

`npm run build` refreshed the gitignored `dist/`; no tracked file changed. `git status` is
clean before and after this check. No file was written except this report. No subagent was
spawned, no container or database touched.

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| C5 | F2 closed — test-count claims match the tree | `README.md` layout line and `BUGS.md` verification summary say 52; the BUGS enumeration names the pool idle-error test; `npm test` reports 52 with the stated split | required | evaluated | PASS — `README.md:150` reads "tests/ Vitest + supertest (52 tests)"; `BUGS.md:95-96` reads "`npm test` — 52 tests across auth, bootstrap guards, app error handling, pool idle-error handling, repository, and route" (six categories, the pool test now named). `vitest run` → 6 files, 52 passed: auth 18, bootstrap 3, app 6, db 1, orders-repo 9, orders-route 15. No other test-count claim survives outside `reviews/` and the historical `tasks.md` lines |
| L1 | F3 closed — repo language rule | zero Cyrillic under `git ls-files`; the checkpoint approval note is English-only | required | evaluated | PASS — `git grep -P '[\x{0400}-\x{04FF}]'` over the tracked tree returns no match (exit 1), and a `perl` sweep over `git ls-files` also returns none, including the two review reports added in this range. `tasks.md:36` now reads "approved by the user in conversation 2026-12-02 (after the checkpoint summary)", no quotation; `tasks.md:76` keeps the English "yes" quote |
| C1 | Commit `1bf0809` scope | the test commit touches only `tests/auth.test.ts`, is additive, pins the amended delta's trimmed-ids clause, and is recorded | required | evaluated | PASS — `git show --stat` reports one file, 9 insertions, no deletions. The test mints `" m-1 "` and asserts `200` plus `{merchantId: "m-1"}`, which is clause `spec.md:10` (required `merchantId` claim, trimmed) and scenario line `:21`; it is the positive half the ship test-engineer flagged as unpinned (negative whitespace-only case already existed). Recorded at `tasks.md:91` as a ship-note addendum naming the commit and the reason. Scope note: the `Fix C4` `Files:` line does not list `tests/auth.test.ts`; the addendum is the scope record for it, which is sufficient — the path is a test for a clause this same change amended |
| C4 | Fix C4 stays closed | `src/db.ts` and `tests/db.test.ts` untouched since `694f2de` | required | evaluated | PASS — `git log 694f2de..7587d05 -- src/db.ts tests/db.test.ts` is empty and `git diff 694f2de..7587d05 -- src/ tests/` contains only the `tests/auth.test.ts` addition. Cycle-1 evidence for C4 and C4-nv therefore stands unchanged |
| T1 | Gates | typecheck, lint, test, build all green on the tree head | required | evaluated | PASS — typecheck 0, lint 0 (16 files, no diagnostics), test 0 (6 files, 52/52), build 0; `dist/` stays ignored and unstaged |
| S1 | Cycle-2 diff is record-only | `7587d05` changes no code, test, config or spec | optional | evaluated | PASS — `BUGS.md` (4), `README.md` (2), `tasks.md` (3), this report (new), and `reviews/ship-test-engineer.md` (31: its moving-tree note now states the outcome and it gains row T9). No `src/`, `tests/`, config or delta-spec change, so no full-row re-run was triggered |
| C4-rec | `Fix C4` entry state | the box reflects shipped, twice-reviewed work | optional | **evaluated — not met** | NOT MET — `tasks.md:89` is still `- [ ]` after the fix shipped in `694f2de` and the cycle-2 record closed both blockers. Cycle 1 asked for the tick in the commit that closes C5 and L1 (`7587d05`); it did not happen. One-character edit, and the only non-green row here |

## Verdict

**DEGRADE** — both required blockers from cycle 1 are closed: F2 (counts now 52 in both
docs, pool test enumerated, and the split matches the run) and F3 (no Cyrillic anywhere in
the tracked tree, approval note English-only). C1 is in scope and correctly recorded, C4
stays closed, and all four gates are green at 52/52.

The single non-green row is optional: the `Fix C4` checkbox at `tasks.md:89` is unticked
although the work it describes shipped and has passed two reviews. Tick it in the merge
commit; nothing else is outstanding.

## Merge-readiness

Confirmed, with that one-character record edit pending. The delta-spec table from
`ship-fix-c4-recheck.md` holds unchanged: `tenant-auth` (auth middleware, all amended
clauses, weak-secret scenario), `orders-api`, `health` and the D017 error contract all
describe shipped behavior — and the amended trimmed-ids clause now has both its negative
and positive case pinned, so nothing in the delta is asserted without a test. `1bf0809`
and `7587d05` add no code risk; the fix range is documentation and one test. Merge after
ticking `tasks.md:89`.