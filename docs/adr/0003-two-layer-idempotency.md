# 0003. Two-layer idempotency for offer accept

Date: 2026-12-02

## Context

Accepting a cancellation-save offer applies a real effect (pause,
downgrade, discount). A retry of the same request must not apply it twice,
and two different operations must not both apply. The transport layer
(duplicate sends, timeouts) and the business layer (no second effect on an
already-changed subscription) are different problems with different
answers. A single mechanism for both either leaks business rules into the
schema or leaves a check-then-act race.

## Decision

Two layers, one transaction (D008, D020):

1. **Transport dedup** — a unique `(merchant_id, idempotency_key)` slot.
   The client sends a required `Idempotency-Key` (opaque, ≤ 128 chars),
   generated once per logical operation and reused on retry. A recorded
   key replays the stored outcome snapshot with 200.
2. **Business invariant** — a pure domain function (`canAcceptOffer`)
   re-checked inside the transaction after `SELECT ... FOR UPDATE` on the
   subscription row. A different key on an already-applied operation, a
   stacked discount, a paused subscription or a cooldown violation fails
   409. No business rule lives in a DB constraint or trigger.

Order inside the transaction: lock the subscription, re-read the attempt
against the locked state, re-check the invariant, claim the key slot,
apply the effect, record the outcome. The post-lock re-read is what makes
a concurrent same-key duplicate replay 200 instead of failing the
eligibility re-check with 409 (ship review test-F2 and the pre-lock
observation): every key/status decision is made on the freshest committed
row, never on a pre-lock snapshot. The replay is bound to the attempt id
in the path on every replay site.

## Consequences

- Easier: exact-once effects under real concurrency (verified live: 8
  parallel same-key accepts → 8×200, one effect; different keys race →
  one 200 and one 409). Retries are safe by construction.
- Harder: two mechanisms to understand, and the row lock serializes
  concurrent accepts on one subscription. The key namespace is
  merchant-wide while lookups are subscriber-scoped; a cross-subscriber
  collision answers a generic 409 (recorded residual, D020 unchanged).
- Watch: any new replay path must keep the attempt-id binding and must
  decide status after the lock. A pre-lock status check reintroduces the
  race this ADR closes.
