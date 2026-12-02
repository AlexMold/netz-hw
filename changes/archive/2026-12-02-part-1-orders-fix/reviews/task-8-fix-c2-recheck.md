# Task 8 — Fix C2 recheck (cycle 1), adversarial

reviewed: `6a20d8f` (fix range `54cbd67..6a20d8f`) |
reviewedBy: adversarial (1 fresh context, targeted one-row recheck) |
cycle: 1 |
decisionLog checked: D001, D003, D004, D006, D007, D011, D012, D014, D015, D016 |
window: 2026-12-02 11:47Z–12:05Z |
recheckCondition: re-run C2-6 after any further edit to `BUGS.md`; re-run C7-1..C7-5
after any further edit to `README.md`; re-run T1 after any change to code, tests or
`package.json`. This recheck covers the doc-side fixes only — it does not re-open the
C2-7/C2-8 live-path evidence, which the fix diff does not touch.

## Method

Read: `changes/part-1-orders-fix/reviews/task-8-adversarial.md` (blocker + optional
findings), `changes/part-1-orders-fix/tasks.md` (task 8 and the new `Fix C2 (cycle 1)`
entry), `BUGS.md`, `README.md`, `docs/decision-log.md` (D012/D015 rows), and the four
malformed-row tests in `tests/orders-route.test.ts`. Verified the fix diff itself
(`git diff 54cbd67..6a20d8f`): `BUGS.md`, `README.md`, `tasks.md` and the prior gate
report, nothing else.

Ran: `npm run typecheck` (exit 0), `npm run lint` (exit 0, 15 files), `npm test`
(50 passed / 5 files), `npm run build` (exit 0). Working tree clean afterwards — no
build artifact was added. No file was edited except this report. No subagents, no live
probes (not needed: the diff is markdown only).

## Checks

| ID | Subject | Criterion | Requirement | State | Result |
|----|---------|-----------|-------------|-------|--------|
| C2-6 | BUGS 6 — malformed-row test claim | `BUGS.md:89-91` matches what each of the four tests asserts | required | evaluated | PASS — `BUGS.md` now splits the set instead of claiming "each". Test-by-test: wrong type (`tests/orders-route.test.ts:140-150`) 500 + `body === {error:"internal error"}` + `text` excludes `o-1`; float `total_cents` (173-183) 500 + generic body + `text` excludes `12.5`; unknown status (152-161) 500 + exact generic body (body equality admits no row data, which is the no-leak claim); empty id (163-171) 500 only. The doc's "first three" follows its own list order (wrong type, float, unknown status) and its "empty-id test asserts the fail-closed 500" matches the status-only assertion |
| C1 | Fix diff scope | only doc files in the declared `Files:` list | required | evaluated | PASS — `BUGS.md` 3 lines, `README.md` 23 lines, `tasks.md` +5 (the `Fix C2 (cycle 1)` entry), plus the prior gate report added; no code, tests, config or generated output |
| C7-1 | README Status | gate-before-done process statement, no premature review claim | optional | evaluated | PASS — `README.md:155-157` states that every task passes a fresh-context review gate before it is marked done; it no longer asserts that every task has been reviewed, and it no longer claims Part 1 complete ahead of converge |
| C7-2 | Layout entries | listed paths exist or carry their condition | optional | evaluated | PASS — `src/scripts/` is now listed (line 141) and exists; `docs/` reads "decision log (ADRs land at converge)"; the tree still holds `docs/decision-log.md` only, so the ADR entry is labelled, not asserted |
| C7-3 | Key Decision 3 evidence | perf tradeoff cites the measured quantity honestly | optional | evaluated | PASS — `README.md:94-96` cites whole-request p50 0.84 ms / p95 1.36 ms, states the parse share is not isolated, and points at `tasks.md` Evidence; those numbers and the probe conditions (n=200 sequential, single client) are at `changes/part-1-orders-fix/tasks.md:57` |
| C7-4 | Concurrency simulation | planned work is not stated as performed | optional | evaluated | PASS — `README.md:115-117` says the simulation is planned for the Part 2 migration demo and has not been performed; seed data is presented as the stand-in it is, and the premise/worked split is explicit |
| C7-5 | Key Decision 2 citation | cites an active decision | optional | evaluated | PASS — cites `D003, D015` (`README.md:85-86`); `docs/decision-log.md:16` marks D012 "superseded by D015" and D015 (line 19) is active and retains the inward dependency rule cited |
| C7-6 | BUGS 6 list order | enumeration order supports the "first three" reading | optional | evaluated | PASS (informational) — the parenthetical order (wrong type, float, unknown status, empty id) differs from file order (wrong type, unknown status, empty id, float). Read against file order, "first three" would include the empty-id test. The claim is correct under the doc's own listing, and the empty-id test is named separately, so no misleading claim survives; a follow-up edit could sort the list into file order |
| C5 | Test count claim | "50 tests" | required | evaluated | PASS — `vitest run`: 50 passed across 5 files, matching `README.md:144` |
| T1 | Gates | typecheck, lint, test, build | required | evaluated | PASS — all four exit 0; 50/50 tests; tree clean after the run |
| C3 | Changed-code correctness | n/a — markdown only | notApplicable | notApplicable | — |
| C4 | Changed-code error handling | n/a — markdown only | notApplicable | notApplicable | — |
| T2/T3/T4/T5 | Code review rows | n/a — markdown only | notApplicable | notApplicable | — |
| W1–W6 | UI rows | n/a — no UI | notApplicable | notApplicable | — |

## Verdict

**PASS** — C2-6 closed; all five optional wording findings closed; gates green.

Rows checked against the decision log: D001, D003, D004, D006, D007, D011, D012, D014,
D015, D016 — no row contradicts the corrected README text.

Cycle: 1. Recheck condition: re-run C2-6 after any further edit to `BUGS.md`, C7-1..C7-5
after any further edit to `README.md`, T1 after any change to code, tests or
`package.json`. C2-7/C2-8 (live run paths) stay valid as long as `docker-compose.yml`,
`src/scripts/mint-token.ts`, `package.json` and `.env.example` are unchanged.