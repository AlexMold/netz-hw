# cancellation-flow — living spec

Verified behavior. Merged from the part-2-cancellation-flow change
(archive: `changes/archive/2026-12-02-part-2-cancellation-flow/`).

## Requirement: subscriber context required
Subscriber-scoped endpoints SHALL require the `subscriberId` claim in the
verified token; a valid merchant-only token SHALL receive 403 with a
generic body. Scope (merchant AND subscriber) SHALL come only from verified
claims; client-supplied ids SHALL never influence data access.

### Scenario: merchant-only token
- **WHEN** a valid token without subscriberId calls a cancellation endpoint
- **THEN** the response is 403 and no data access occurs

## Requirement: start cancellation
The system SHALL expose `POST /v1/subscriptions/:id/cancellation` creating
a cancellation attempt (status started) for the owned, active subscription.
At most one open attempt per subscription: a repeat start SHALL return the
existing open attempt. The response SHALL include the attempt and a
subscription snapshot.

### Scenario: first start
- **WHEN** the subscriber starts cancellation on their active subscription
- **THEN** an attempt with status started is created and returned with the subscription snapshot

### Scenario: repeat start
- **WHEN** start is called while an open attempt exists
- **THEN** the existing attempt is returned and no duplicate is created

## Requirement: eligible offers
The system SHALL expose `GET /v1/cancellation-attempts/:id/offers`
returning only offers from the merchant's active catalog that pass the
pure domain eligibility rules (active subscription, tenure ≥ 30 days,
90-day cooldown per accepted offer type, cheaper active plan required for
downgrade — documented demo assumptions). Rules SHALL be unit-testable
without a database.

### Scenario: eligible set
- **WHEN** offers are fetched for an attempt whose subscription passes the rules
- **THEN** the response lists exactly the catalog offers passing eligibility

### Scenario: cooldown
- **WHEN** an offer of the same type was accepted within 90 days
- **THEN** that offer type is absent from the response

## Requirement: idempotent accept
The system SHALL expose `POST /v1/cancellation-attempts/:id/accept` with
body { offerId } and a REQUIRED `Idempotency-Key` header (opaque, ≤ 128
chars; missing → 400). Within ONE transaction the service SHALL: lock the
subscription row (SELECT ... FOR UPDATE), re-read the attempt against the
locked state, re-check the domain invariant, claim the unique
(merchant_id, idempotency_key) slot, apply the offer effect, and record the
outcome snapshot. A retry with the same key SHALL replay the stored outcome (200)
without re-applying — including when a concurrent winner committed while
the request waited on the lock; a different key on an already-applied
operation SHALL fail 409 via the invariant. An ineligible offer SHALL fail
409.

### Scenario: concurrent same-key duplicate
- **WHEN** several accepts with the SAME key race on one attempt
- **THEN** exactly one applies the effect and every other request replays the stored outcome with 200 (verified live: 6 parallel accepts → 6×200 at cycle 1, and 8 parallel → 8×200 after the pre-lock fix; one effect in both)

### Scenario: key bound to its attempt
- **WHEN** a request replays a recorded key but names a DIFFERENT attempt id in the path (on the cheap replay path or after a unique-violation race)
- **THEN** the response is 409; the stored outcome of another attempt is never returned

### Scenario: first accept
- **WHEN** accept arrives with a fresh key and an eligible offer
- **THEN** the effect is applied once, the outcome is stored, and the response is 200 with the outcome

### Scenario: same-key retry
- **WHEN** accept is retried with the same key (timeout, duplicate send)
- **THEN** the stored outcome is replayed with 200 and no second effect occurs

### Scenario: different-key duplicate
- **WHEN** accept arrives with a different key for an already-applied operation
- **THEN** the response is 409 and no second effect occurs

### Scenario: concurrent duplicates
- **WHEN** two accepts with different keys race on the same subscription
- **THEN** the row lock serializes them: exactly one applies, the other gets 409

### Scenario: missing key
- **WHEN** accept arrives without Idempotency-Key
- **THEN** the response is 400 and no transaction starts

## Requirement: confirm cancellation
The system SHALL expose `POST /v1/cancellation-attempts/:id/confirm`
moving the attempt to confirmed and the subscription to cancelled
(machine-validated). Confirm SHALL be state-based idempotent: a repeat
confirm returns the same result; confirm from confirmed/abandoned states
SHALL fail 409.

### Scenario: confirm from started
- **WHEN** confirm is called on a started attempt
- **THEN** the subscription is cancelled and the attempt confirmed with completed_at

### Scenario: repeat confirm
- **WHEN** confirm is called again on a confirmed attempt
- **THEN** the response is 200 with the same final state and no new effect
