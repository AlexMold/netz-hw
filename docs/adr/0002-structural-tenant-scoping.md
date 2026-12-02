# 0002. Structural tenant scoping and domain-owned invariants

Date: 2026-12-02

## Context

The original orders module leaked cross-tenant data through a missing
`merchant_id` filter — a bug class that per-route discipline can review but
not enforce. Part 2 adds money-touching writes (offer acceptance) with
client-retry semantics, where a double-apply corrupts data silently.

## Decision

- Repository layer requires `merchantId` by type AND a runtime guard
  (own-property, trimmed, non-empty); parameterized SQL only; no scope-less
  query path exists (D003).
- Dependency rule points inward: domain imports nothing from express/pg;
  boundary schemas live in validation.ts (D012, amended by D015).
- Business invariants (eligibility, no double-accept) are pure domain
  functions called by services inside ONE transaction serialized with
  SELECT ... FOR UPDATE on the subscription row; idempotency dedup stays a
  DB unique slot (merchant_id, idempotency_key); no business rules in
  constraints or triggers (D008).
- Reads bypass the service layer (CQRS-lite) — explicitly a
  first-implementation simplification, commented in the route (D011).

## Consequences

Easier: the isolation bug class becomes unrepresentable rather than merely
reviewed; invariants are unit-testable without a database; retries are safe
by construction (key slot + invariant + lock).
Harder: more layers than a minimal patch; two paths to learn (reads vs
commands); row-lock contention on hot subscriptions is possible — watch it
when Part 2 load arrives.
Reopen condition: read logic grows beyond a listing (add a service layer
for reads), or cross-aggregate transactions appear (revisit aggregate
boundaries).
