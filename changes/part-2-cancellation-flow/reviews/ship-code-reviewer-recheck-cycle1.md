reviewed: 317e944..464945d | reviewedBy: code-reviewer (recheck cycle 1) | decisionLog: D001, D003, D004, D005, D006, D007, D008, D009, D010, D011, D013, D014, D015, D016, D017, D018, D019, D020, D021, D023, D024, D025, D026, D027, D028, D029, D030, D031, D032, D033, D034, D035, D036 (D002, D012 read as superseded; D022 read with the D035 clarification) | window: 2026-12-02 13:58Z–14:04Z | recheckCondition: diff changed / gates re-run / spec amended

## Verdict

**BLOCK** — 1 required finding (C2, F1). 1 optional finding (F2, DEGRADE).

The C2-F1 fix from cycle 1 holds. `startCancellation` now locks, checks and inserts in one transaction on one client, and the guard tests pin that order. The C7-F2 comment fix holds.

The new same-key replay path does not hold in one interleaving. A duplicate accept still answers 409 when the winner commits between the cheap key read and the first in-transaction read.

## Rubric rows

| # | Check | Req | State |
|---|---|---|---|
| C1 | diff touches nothing outside the spec tasks, Discovered Tasks and the logged remediation | required | evaluated — PASS |
| C2 | every acceptance criterion of every task has evidence IN CODE (file/path) | required | evaluated — FAIL (F1) |
| C3 | no type escapes (`any`/casts) at trust boundaries | required | evaluated — PASS |
| C4 | new failure paths are handled or explicitly rethrown with a comment | required | evaluated — PASS |
| C5 | no committed junk: TODO/FIXME/debug/log breakage | required | evaluated — PASS |
| C6 | no copy-paste duplicates > 30 lines and no new functions > 200 lines without a reason | optional | evaluated — PASS |
| C7 | naming doesn't lie | optional | evaluated — PASS |
| C8 | nothing in the diff contradicts an `active` decision-log row | required | evaluated — PASS |

## Findings

### F1 — C2, required, BLOCK: a same-key duplicate still answers 409 in one interleaving

The cycle-1 fix reads the attempt twice before the lock. Line 265 of `src/services/cancellation.ts` decides the status first. The replay check at line 286 runs only after the lock.

- `acceptOffer` reads the attempt at line 259. Line 265 throws `conflict()` for any status other than `started`.
- The cheap key read runs earlier, on the pool. The lock comes later, at line 269. The replay check is at line 286.
- A winner that commits between the pool read and line 259 makes line 265 see `offer_accepted`. The request then gets 409, not a replay.
- The window is one pool acquire, one `BEGIN` and one round trip. A saturated pool widens it.
- Reproduced with a temporary unit probe. The probe set `getAttemptByKey` to null and `getAttempt` to the winner's committed row.
- Probe output: `{"status":409,"replayed":null,"lockCalled":0,"txStatements":["BEGIN","ROLLBACK"]}`. `lockSubscription` is never called, so line 265 decides.
- The delta scenario `concurrent same-key duplicate` (`changes/part-2-cancellation-flow/specs/cancellation-flow/spec.md`) says every other request replays 200. The code cannot guarantee this.
- The new test `concurrent same-key winner committed while we waited: post-lock re-read replays 200` models only the case where line 259 sees `started`. It does not cover F1.
- The live 6-way probe passes for the same reason. All six requests pass line 259 before the winner commits.
- The comment at line 263 says the same key is "replayed above". In this interleaving nothing replays above. Line 265 answers 409.

Fix (small): compare the key on the pre-lock row and replay there, or delete line 265. Line 287 repeats the same status check after the lock.

Guard: one test where `getAttempt` returns the winner's committed row on its first call. Expect 200 and one replay.

### F2 — optional, DEGRADE: the 23505 replay path skips the attempt-id check

- The catch block resolved the winner through `getAttemptByKey` and returned `replayResult(winner)` without the path-id check added at line 253.
- A key that commits on attempt `a-2` between the cheap read and `setAcceptance` makes a request for `a-1` return `a-2`'s outcome with 200.
- Reachability is low. It needs one key used on two attempts at the same time. A normal duplicate send reuses one URL.
- Fix: apply the same `id !== attemptId` check before the replay in the catch block.
- No required row hosts this finding. C4 stays PASS: the path is handled and commented.

## Non-checklist observations

- **Two uncompressed sizes in one record.** `docs/cwv-measurement.md` line 70 records 271,550 B. Line 93 records 271,294 B. The served bundle is 271,294 B with gzip transfer 99,033 B. The doc records 99,357 B in both places. State one build.
- **Unnamed contract widening.** D020 and the accept requirement say "same key → 200 replay". The security-F4 fix adds an attempt-id binding: a key on another attempt is 409. The delta does not name this case. A retry uses one URL, so the row is not contradicted. Add the case to the delta.
- **Serialization evidence is call order.** The start tests pin lock, then check, then insert, on one client. They do not run concurrent calls. The live 5-way probe is the concurrency evidence and was not re-run (shared demo row).
- **Working tree.** An untracked `.probe/` directory sits in the tree. It is not in the diff and not mine.

## Verification performed

Read-only commands only. No source edits, no commit.

- Gates green: `typecheck` (api + web), `lint` (48 files), `test` (160 api + 20 web), `build`, `build:web`.
- Live stack, read-only: `/healthz` 200, `/readyz` 200, `GET /v1/subscriptions/sub-1` 200 with the dev token, 401 without.
- Served asset: 271,294 B identity, 99,033 B gzip.
- Base image pin: the repo digest of `nginxinc/nginx-unprivileged:1.29-alpine` equals the pinned `sha256:0c79d56aee56…`. The running web service serves the page.
- Diff scanned for absolute paths, local usernames and brief text: none.
- The only added cast is `as unknown as typeof scope` in `tests/repos.test.ts`. It is test-only, not a trust boundary.

## Not run

- Playwright E2E, `npm run demo:record`, live start/accept. They mutate the shared demo row.
- The live 5-way start probe and the 6-way accept probe from the cycle-1 evidence.
- Lighthouse and `npm audit`.