# Task 1 — adversarial review

reviewed: `d78eb51` (root commit, `src/routes/orders.ts`, 16 lines) | reviewedBy: adversarial (1 fresh context) | decisionLog: D001, D002, D003, D004, D005, D006, D007 | window: 2026-12-02 09:14Z–09:24Z | recheckCondition: diff changed / gates re-run / spec amended

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`, both delta specs
(`specs/tenant-auth/spec.md`, `specs/orders-api/spec.md`), `docs/decision-log.md` (D001–D007). No `specs/` living
directory exists yet, so every rubric row was judged against the delta specs and the task claim itself.

Verified: commit topology (root, no parent, single tree entry), byte-level file content (LF, no BOM, no tabs, no
trailing whitespace, no CR, single trailing newline, ASCII apart from two em dashes carried over from the supplied
snippet), noise patterns, and a line-by-line comparison of the committed file against the supplied snippet.

The five defect classes named in the claim were each confirmed present and intentional; per the task brief they are
the deliverable, not a finding. No gates were executed: no `package.json`, `tsconfig.json`, or test runner exists at
this commit, which the Testing Strategy declares by design.

## Rubric 1 — code-reviewer

| check | subject | criterion | state | result |
|---|---|---|---|---|
| C1 | commit `d78eb51` | diff touches only task 1's declared file and no Discovered Tasks | evaluated | pass — one blob, `src/routes/orders.ts`, 16 insertions / 0 deletions; Discovered Tasks is empty |
| C2 | acceptance criteria | each has evidence in the repo | evaluated | pass with findings F1, F2 — `git show --stat HEAD` lists exactly one file; single-file content reproduced; the "verbatim" part carries a fidelity deviation |
| C3 | trust boundary casts | no type escapes | evaluated | pass-as-mandated — `as string` on the query param is defect (a) of the claim and must be preserved; D004 governs its removal in task 6 |
| C4 | failure paths | handled or explicitly rethrown | evaluated | pass-as-mandated — missing `await` and missing `try/catch` are defect (b) and must be preserved; addressed in task 6 |
| C5 | committed junk | no TODO/FIXME/debug leftovers | evaluated | pass — no `TODO`, `FIXME`, `XXX`, `HACK`, `console.*`, `debugger`; only the snippet's own "contains bugs" header, which is original content |
| C6 | duplication / size | no >30-line copy-paste, no >200-line function | optional | pass — 15-line file, one 3-statement handler |
| C7 | naming | names do not lie | optional | pass-as-mandated — `rows` bound to a Promise is defect (b) and is intentionally preserved |
| C8 | active decisions | nothing contradicts D001–D007 | evaluated | pass — the snapshot is the declared pre-fix baseline (`proposal.md`, Notes); D003/D004 bind the end state delivered in tasks 5–6, D005/D006 land in tasks 2–3 |

## Rubric 2 — security-auditor

| check | subject | criterion | state | result |
|---|---|---|---|---|
| S1 | secrets | no keys/tokens in the diff | evaluated | pass — source text only, no credential-like literals, no `.env` file |
| S2 | SQL/shell/URL sinks | input parameterized or allowlisted | evaluated | pass-as-mandated — the concatenation is defect (a), required verbatim and fixed in task 6; no second sink was introduced |
| S3 | endpoint authorization | permission check, no trusted client id | evaluated | pass-as-mandated — absent auth and absent merchant scope are defects (a)/(c) required verbatim; tasks 4–6 deliver the enforcement |
| S4 | PII / logs / third parties | nothing sensitive emitted | evaluated | pass — no logging statements, no outbound calls, no client-response data beyond the snippet's own payload |
| S5 | dependencies | pinned version + CVE check | notApplicable | no dependency manifest at this commit (D005 tooling arrives in task 2); the `express` package and the db module import are both unresolved, declared in `proposal.md` |
| S6 | file/network surfaces | validated, or none exist | notApplicable | commit contains no upload, path handling, or network surface |

## Rubric 3 — test-engineer

| check | subject | criterion | state | result |
|---|---|---|---|---|
| T1 | gate suite | tests, lint, typecheck, build green | notApplicable | no `package.json`, `tsconfig.json`, or scripts exist at this commit; Testing Strategy assigns task 1 to git evidence, and the unresolved db module import is the declared pre-scaffold state |
| T2 | new behavior | covered by a test from the Testing Strategy | notApplicable | task 1 adds no behavior under test; strategy states tasks 1–3 carry no unit tests by design |
| T3 | assertions | assert the spec criterion, not implementation detail | notApplicable | no tests in this commit |
| T4 | edge cases | empty/boundary/failure paths tested | notApplicable | no tests; strategy defers these to tasks 4–6 |
| T5 | existing tests | none weakened without a spec basis | notApplicable | repo contains zero tests at this commit |
| T6 | fixtures | independent of order/network/clock | optional | notApplicable | no fixtures |

## Rubric 4 — web-performance-auditor

| check | subject | criterion | state | result |
|---|---|---|---|---|
| W1 | applicability | is this a UI change | notApplicable | backend-only commit; no frontend, no route rendering |
| W2 | measurand | LCP/INP/CLS named for the changed route | notApplicable | follows W1 |
| W3 | number as indication | tool, device, window, baseline delta | notApplicable | follows W1 |
| W4 | critical path | no unbounded deps, lazy-load as specified | notApplicable | follows W1; no client bundle exists |
| W5 | reflow | no forced reflow in loops | optional | notApplicable | no UI code touched |
| W6 | a11y | no regressions in touched UI | notApplicable | follows W1 |

## Extra adversarial checks

| check | subject | criterion | state | result |
|---|---|---|---|---|
| E1 | commit topology | claim: root / first commit | evaluated | pass — no `parent` line in the commit object; `git rev-list --max-parents=0 HEAD` returns `d78eb51`; local `main` and `origin/main` both point at `d78eb51` |
| E2 | commit metadata | no private identifiers, no brief text | evaluated | pass — author and committer e-mail is a GitHub noreply address; message is English and describes only the snapshot |
| E3 | file encoding | clean bytes | evaluated | pass — LF only, no BOM, no CR, no tabs, no trailing whitespace, single trailing newline, longest line 80 chars |

## Findings

**F1 (minor, required row C2) — the snapshot is not fully verbatim: the snippet's trailing two-line context
comment is absent.** The committed file reproduces every statement of the supplied snippet exactly (imports, router
construction, the `as string` cast, the unawaited `pool.query`, the concatenated SQL string, the serialized promise,
the export), so all five defect classes are preserved and nothing was silently fixed. What is missing is the
trailing comment block after the export, which records the auth shape (`req.auth = { merchantId }`) and the `orders`
table columns. Fidelity is 16 of 18 content lines; blank-line whitespace also differs, which is irrelevant.

Impact: no behavioral or security consequence, and no defect class is lost. What is lost is (i) the literal truth of
the acceptance criterion "content matches the provided snippet verbatim", and (ii) a documented statement of the
`orders` columns at exactly the point where task 3 will recreate them.

Recommended handling — do not rewrite published history. `d78eb51` is already on `origin/main` and is the assessment's
required first commit, so the fix is a one-line amendment of the record, not of the commit: either soften the wording
in `changes/part-1-orders-fix/tasks.md` (task 1 acceptance) and in `proposal.md`'s scope note from "verbatim" to "all
code lines verbatim; trailing context comment dropped", or state the dropped comment explicitly in task 3's
`db/init.sql` assumption. Either is acceptable; silence is not, because it is the only place where the claim
overstates what shipped.

**F2 (optional, row C2) — the verbatim claim is not independently checkable from the repo.** The reference snippet
lives outside the repository (correctly — it is assessment input and must not be committed), and no cheap attestation
is recorded, so an external reviewer of this repo has no way to confirm the match or discover F1 on their own. A
hash, line count, or statement of intentional deviations recorded in the change artifacts would close this without
copying any protected text. Suggested recheck: after the record is amended, add one sentence to task 1 in
`tasks.md` naming the deviation; no new file is needed.

No other finding survived inspection. Specifically checked and cleared: extra files or hidden deletions in the
commit; staged-but-uncommitted private files (`.gitignore`, `AGENTS.md`, `changes/`, `docs/` are untracked, and the
ignored local context file is not in the tree); a silently added guard, `await`, or parameterized query; a debug log
or `console.log` planted for later; non-English content; credentials; imports altered to look safer; and a
squashed/pre-dated history.

## Verdict

**DEGRADE** — zero required rows failed and zero required rows were skipped silently. The commit, the topology, the
preserved defect set, and the privacy posture all hold. The one substantive deviation is F1 (claim says "verbatim",
two trailing comment lines absent), which is a record-accuracy defect, not a code defect, and is fixable by amending
the task record without touching the commit. Recommend the record be amended before task 2 is committed so the
history does not carry a claim the reviewer can falsify in one diff; no re-run of this review is needed for that
amendment alone.

## Decision-log rows checked

D001 (JWT auth model — not contradicted; snapshot has no auth, mandated by the task), D002 (one task at a time —
satisfied; single commit, single file), D003 (repository with required merchantId — snapshot has no scope, declared
pre-fix baseline, end state in task 5), D004 (validate both boundaries, never `as string` — snapshot keeps `as
string`, declared pre-fix baseline, end state in task 6), D005 (library set — no manifest yet, task 2), D006 (local
Postgres + `db/init.sql` — task 3, no contradiction), D007 (status allowlist and error contract — task 6, no
contradiction). All seven active; no row is contradicted by content that is meant to persist past this task.

## Limits of this review

No gates were run (none exist at this commit) and no server was started, so behavior is judged from source text only,
which is what the Testing Strategy declares for task 1. The verbatim comparison was made against the supplied snippet
text outside the repository; since it is not committed, the comparison cannot be replayed from the repo alone (F2).
Nothing outside `src/routes/orders.ts` was in scope: later tasks' files were untracked at review time and were not
assessed.