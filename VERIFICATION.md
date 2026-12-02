# VERIFICATION.md

The part built most with a coding agent: the **accept-offer idempotency
path** — `src/services/cancellation.ts` (`acceptOffer`),
`src/repositories/attempts.ts`, `tests/accept-offer.test.ts`. The design
(two-layer idempotency, `SELECT … FOR UPDATE` serialization) was chosen by
the author and recorded in D008/D020 and
[ADR 0003](docs/adr/0003-two-layer-idempotency.md); the implementation and
its first tests were agent-produced.

## What the agent produced

One transaction: claim the idempotency-key slot, lock the subscription,
re-check the domain invariant, apply the offer effect, record the outcome
snapshot. Same key → replay the stored outcome; invariant violation → 409;
missing key → 400. Plus unit tests, including a "concurrent duplicate" test
that **mocked** a unique violation (23505).

## What was rejected or rewritten

**1. The mocked race test proved nothing.** The live claim
(`WHERE idempotency_key IS NULL`) returns no row rather than raising 23505,
so the mocked branch was never reached in production. A live 6-way probe
with one key returned **1×200 + 5×409**: losers waited on the lock, then
re-checked eligibility against a stale pre-lock attempt snapshot, and the
90-day cooldown removed the offer. Rewritten: re-read the attempt **after**
the lock; the same key replays 200. Commit `3414315`.

**2. The pre-lock read still decided status.** A winner committing between
the cheap key lookup and that read could reject a duplicate that must
replay. Rewritten: the pre-lock read only resolves which subscription to
lock; **every** key/status decision is made post-lock on the fresh row.
Commit `3280875`.

**3. The 23505 catch path replayed without binding the attempt id.** A key
committed on another attempt could return that attempt's outcome with 200.
Rewritten: the same `id !== attemptId` check in the catch path; mismatch →
409. Commit `6d32e4d`.

Rejected in the same cycle: `startCancellation` reading and inserting
outside a transaction — two concurrent starts could create two open
attempts. Rewritten to lock-first inside one transaction.

## How it was proven before committing

- **Guard tests, one per rewrite** (all in `tests/accept-offer.test.ts`):
  "concurrent same-key winner committed while we waited: post-lock re-read
  replays 200", "winner committed BEFORE the lock: the same key still
  replays 200, not 409", "23505 winner on ANOTHER attempt is a 409, not a
  replay", "replay path rejects a path id that is not the key's attempt",
  "lock happens before the claim, claim before the effect".
- **Live probes against the compose stack**, recorded in
  `changes/archive/2026-12-02-part-2-cancellation-flow/tasks.md`: 5 parallel
  starts → one attempt id, `count(*) = 1`; 6-way same-key accept → 6×200
  with `discount_percent = 20` applied exactly once; 8-way after the
  pre-lock fix → 8×200, one effect.
- **Fresh-context review rechecks** over the whole change; the code recheck
  reached PASS. Reports archived alongside the tasks file.
- **Gates**: 162 API tests + 20 web tests, lint, typecheck, both builds;
  the Playwright E2E green.
- **Recorded limit, not hidden**: the 23505-binding branch has a unit guard
  only. A live probe needs a same-key race across two attempts, and the
  winner's effect makes the second ineligible before the claim.

## Required coverage cross-check

| Requirement | File | Tests |
|---|---|---|
| offer-eligibility unit | `tests/eligibility.test.ts` | 8 |
| idempotency unit | `tests/accept-offer.test.ts` | 21 |
| service orchestration | `tests/cancellation-service.test.ts` | 12 |
| E2E start → accept discount → confirm | `e2e/cancellation.spec.ts` | 1 |

The E2E asserts the **persisted** outcome through the API (discount 20,
then `status = cancelled`), not only UI text. No coverage gap found.
