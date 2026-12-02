reviewed: 317e944..6d32e4d | reviewedBy: code-reviewer (recheck cycle 2) | decisionLog: D001, D003, D004, D005, D006, D007, D008, D009, D010, D011, D013, D014, D015, D016, D017, D018, D019, D020, D021, D022, D024, D025, D026, D027, D028, D029, D030, D031, D032, D033, D034, D035, D036 (D002 and D012 read as superseded) | window: 2026-12-02 14:07Z–14:12Z | recheckCondition: diff changed / gates re-run / spec amended

## Verdict

**PASS** — no required finding. Two observations are recorded below. Neither blocks the merge.

F1 is closed. F2 is closed. I tried to break both and did not find a surviving path.

- **F1.** The pre-lock read no longer decides status. Its only output is `subscription_id`. Every key and status decision now runs on the post-lock row (`src/services/cancellation.ts`, acceptOffer).
  - The post-lock replay test runs before the status test and before the eligibility test. A committed same-key winner therefore replays.
  - The transaction uses the default isolation level (`BEGIN`, no level). Each statement reads the latest committed row. The post-lock read sees a winner that committed during the lock wait.
  - `setAcceptance` writes key, outcome and `offer_accepted` in one UPDATE. A row with the key always carries the outcome. A replay can never read a half-claimed row.
  - Adversarial interleavings I walked and rejected: winner commits before the lock (replay), winner commits during the lock wait (replay), loser holds the lock first (loser applies, winner replays), key held on another attempt of the same subscription (409 by design, see below), key held by another subscriber (409 from the 23505 branch).
  - `setAcceptance` returning null is unreachable for a same-subscription duplicate: the UPDATE and its `idempotency_key IS NULL` guard run under the subscription row lock.
  - The only 409 a same-key duplicate of the same path can still get needs `fresh.status !== 'started'` while `fresh.idempotency_key` is null. `setAcceptance` makes that pair impossible in the committed state.
- **F2.** The catch path applies the same `id !== attemptId` check as the cheap path. A 23505 winner on another attempt is a 409. A 23505 winner outside the subscriber scope is still a 409, not a 500.
  - I looked for another path that returns a foreign outcome. Three sites return `replayResult`. The cheap path and the catch path both check the id. The post-lock path reads by path id, so its row is the path attempt. No fourth site exists.
  - The catch path reads with the same scoped query as the cheap path. A visible winner and a missed cheap read can only differ when the winner commits between the two reads. The id check covers that case.
- **Guard tests.** Both guards fail on the pre-fix code and pass on HEAD:
  - `winner committed BEFORE the lock: the same key still replays 200, not 409` (cheap lookup misses, both reads show the winner, no claim, no effect).
  - `23505 winner on ANOTHER attempt is a 409, not a replay (ship code-F2)`.
- **CWV figures.** `docs/cwv-measurement.md` now labels the two measures. I re-measured the served bundle on HEAD: 271,294 B identity and 99,033 B gzip body. The Lighthouse `transferSize` figures and the `curl` body figures now reconcile.
- **Contract widening.** The delta names `key bound to its attempt` as a scenario, covering both the cheap replay path and the unique-violation race. That matches the code and does not contradict D020.

## Rubric rows

| # | Check | Req | State |
|---|---|---|---|
| C1 | diff touches nothing outside the spec tasks, Discovered Tasks and the logged remediation | required | evaluated — PASS |
| C2 | every acceptance criterion of every task has evidence IN CODE (file/path) | required | evaluated — PASS |
| C3 | no type escapes (`any`/casts) at trust boundaries | required | evaluated — PASS |
| C4 | new failure paths are handled or explicitly rethrown with a comment | required | evaluated — PASS |
| C5 | no committed junk: TODO/FIXME/debug/log breakage | required | evaluated — PASS |
| C6 | no copy-paste duplicates > 30 lines and no new functions > 200 lines without a reason | optional | evaluated — PASS |
| C7 | naming doesn't lie | optional | evaluated — PASS |
| C8 | nothing in the diff contradicts an `active` decision-log row | required | evaluated — PASS |

## Observations (no row fails)

- **Delta step order does not match the code.** The idempotent-accept requirement lists `claim the unique (merchant_id, idempotency_key) slot` before `re-check the domain invariant`. The code re-checks eligibility and the invariant first, then calls `setAcceptance` (`src/services/cancellation.ts`). The behaviour is the same under one transaction and a rollback, so this is not a defect of the code. The sentence reads as a sequence. Reorder the two steps before the converge merge, as cycle 1 did for the lock/claim order.
- **The delta keeps the pre-fix concurrency figure.** The `concurrent same-key duplicate` scenario cites `6 parallel accepts → 6×200`. The post-fix probe recorded in `tasks.md` is 8-way. My read-only recheck reproduced 8×200 on HEAD with one effect. The old figure is not false; it is stale. Point the scenario at the post-fix probe.
- **No remediation entry for the 23505 binding.** `changes/part-2-cancellation-flow/tasks.md` has an entry for every cycle-1 fix except this one. The fix lives in the commit message and in the delta only. Add a one-line entry under `Remediation — ship review cycle 1` so the ledger closes the finding.

## Verification performed

Read-only commands, plus one rebuild of the reviewed HEAD. No source edits, no commit.

- Gates green on HEAD: `typecheck` (api + web), `lint` (48 files), `test` (162 api + 20 web), `build`, `build:web`.
- The targeted suite `tests/accept-offer.test.ts` runs 21 tests green, including both new guards.
- The running api image predated HEAD (it lacked the F2 comment). I ran `docker compose build api && docker compose up -d --force-recreate api`, then confirmed the F2 code is in the container.
- Live 8-way same-key accept probe on one attempt: 8×200, `replayed:true` in 7 responses, `discount_percent` 20 once, one attempt carries the key.
- Live key binding on the cheap path: same key, path attempt `probe-attempt-b` → 409 `{"error":"conflict"}`; the correct path attempt replays 200 with its own row.
- Demo state reset afterwards (`cancellation_attempts` cleared, `sub-1` back to `active`/0). Working tree clean.
- Diff scanned for absolute paths, local usernames, brief text and secrets: none. The only casts in the diff are test-only (`tests/repos.test.ts`); the `code` cast in the 23505 catch reads a driver error, not a trust boundary.
- `docs/cwv-measurement.md` — the only doc change in the two commits — matches the measured sizes.

## Not run

- `npm run test:e2e`, `npm run demo:record`, `npm run demo:live-migration` (excluded by the review instructions).
- The 23505 id-mismatch branch live. It needs a same-key race on two attempts, and the effect of the winner makes the second attempt ineligible before the claim. The unit guard covers the branch.
- Lighthouse re-run; `docs/cwv-measurement.md` and D036 cover the accepted protocol limitation.