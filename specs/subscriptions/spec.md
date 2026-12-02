# subscriptions — living spec

Verified behavior. Merged from the part-2-cancellation-flow change
(archive: `changes/archive/2026-12-02-part-2-cancellation-flow/`).

## Requirement: subscription read
The system SHALL expose `GET /v1/subscriptions/:id` returning the
subscription only when it belongs to BOTH the authenticated merchant and
subscriber; otherwise 404 (no existence leak). Reads go route → repository
directly (CQRS-lite, first-implementation simplification, commented).

### Scenario: owned subscription
- **WHEN** the token's merchant+subscriber own the subscription
- **THEN** the response is 200 with id, plan, status, period dates, paused_until, discount_percent

### Scenario: foreign subscription
- **WHEN** the subscription belongs to another merchant or subscriber
- **THEN** the response is 404 with a generic body

## Requirement: subscription lifecycle effects
Subscription state changes SHALL happen only through validated transitions
(shared domain machine): accept pause → status paused + paused_until set;
accept downgrade → plan_id changed to the cheaper plan; accept discount →
discount_percent set for the cycle; confirm cancellation → status
cancelled. Effects and attempt outcome SHALL be written in one transaction.

### Scenario: pause effect
- **WHEN** a pause offer is accepted
- **THEN** the subscription is paused with paused_until = now + the offer's days, and the attempt outcome records it

### Scenario: discount effect
- **WHEN** a discount offer is accepted
- **THEN** discount_percent equals the offer's percent and the attempt outcome records it

### Scenario: cancellation effect
- **WHEN** cancellation is confirmed
- **THEN** the subscription status is cancelled and the attempt is confirmed with completed_at
