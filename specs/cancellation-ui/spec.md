# cancellation-ui — living spec

Verified behavior. Merged from the part-2-cancellation-flow change
(archive: `changes/archive/2026-12-02-part-2-cancellation-flow/`).

## Requirement: machine-driven flow
The cancellation UI SHALL be driven by a state machine wrapping the SHARED
domain config (src/domain/cancellation-machine.ts) — no ad-hoc boolean
flags for lifecycle. UI-only states (loading, error, selecting) SHALL live
in the frontend wrapper, not in the shared config. The flow SHALL render
loading, error, and success states.

### Scenario: shared lifecycle
- **WHEN** the user moves through start → offers → accept/confirm
- **THEN** transitions follow the shared machine config; the backend validates the same lifecycle

### Scenario: failure state
- **WHEN** an API call fails
- **THEN** the UI renders an error state with a retry path, not a frozen screen

## Requirement: optimistic accept with rollback
Accepting an offer SHALL optimistically render the applied effect
immediately; on failure (409/500/network) the UI SHALL roll back to the
previous state and show the error. The Idempotency-Key SHALL be generated
once per logical operation and reused on retry.

### Scenario: optimistic success
- **WHEN** accept succeeds
- **THEN** the optimistic state is confirmed by the server outcome

### Scenario: rollback
- **WHEN** accept fails after the optimistic render
- **THEN** the UI restores the previous state and shows the error

### Scenario: retry key reuse
- **WHEN** the user retries a failed accept of the same operation
- **THEN** the same Idempotency-Key is sent

## Requirement: accessible flow
The flow SHALL be keyboard-operable with labeled controls, managed focus
across steps, and aria-live announcements of state changes; no critical
violations in an automated a11y audit.

### Scenario: keyboard path
- **WHEN** the user completes start → accept using only the keyboard
- **THEN** every step is reachable and announced

## Requirement: measured Core Web Vital
One Core Web Vital (LCP) SHALL be measured on the cancellation page with
Lighthouse lab, recording tool/version, device/network profile, window,
and the number (lab-only locally — stated, not hidden).

### Scenario: recorded measurement
- **WHEN** the measurement runs
- **THEN** the number is recorded with the full conditions triple in docs
