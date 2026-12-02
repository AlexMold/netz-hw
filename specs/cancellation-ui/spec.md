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

accept, accessibility, measured Core Web Vital) are unchanged.

## ADDED Requirements

## Requirement: static asset cache policy
The web server SHALL send an explicit `Cache-Control` policy: Vite
content-hashed assets under `/assets/` SHALL be cacheable for one year and
marked `immutable`; the HTML document SHALL be `no-cache` so a redeploy is
picked up without a stale document referencing removed hashes; the
dev-only token bootstrap SHALL stay `no-store`. The policy SHALL be pinned
by an end-to-end assertion on the real response headers.

### Scenario: hashed asset is immutable
- **WHEN** the browser requests a built asset under `/assets/`
- **THEN** the response carries `Cache-Control: public, max-age=31536000, immutable`

### Scenario: HTML revalidates
- **WHEN** the browser requests the page document (including the SPA fallback route)
- **THEN** the response carries `Cache-Control: no-cache`, so the document is revalidated before reuse

### Scenario: dev token is never cached
- **WHEN** the browser requests `/dev-token.json`
- **THEN** the response still carries `Cache-Control: no-store`

### Scenario: policy pinned by a test
- **WHEN** the E2E suite runs against the compose stack
- **THEN** an assertion on the observed response headers fails if the asset or document policy regresses
