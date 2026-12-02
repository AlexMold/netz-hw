# health — living spec

Verified behavior. Merged from the part-1-orders-fix change
(archive: `changes/archive/2026-12-02-part-1-orders-fix/`); readiness was
added by the part-2-cancellation-flow change (archive:
`changes/archive/2026-12-02-part-2-cancellation-flow/`, D027).

## Requirement: liveness endpoint
The system SHALL expose `GET /healthz` returning 200 `{ "status": "ok" }`
without authentication. It exists for the container healthcheck and SHALL
NOT expose data, touch the database, or sit behind auth. It is a liveness
probe only — readiness (DB reachability) is the separate `/readyz` probe
below, and the container healthcheck SHALL keep using liveness so a DB
blip cannot restart the API.

### Scenario: unauthenticated probe
- **WHEN** the container healthcheck (or any client) requests /healthz without a token
- **THEN** the response is 200 `{ "status": "ok" }` and no data access occurs

### Scenario: data routes stay guarded
- **WHEN** /v1/orders is requested without a token
- **THEN** the response is still 401 — the health endpoint changes no auth behavior

## Requirement: readiness endpoint
The system SHALL expose `GET /readyz` without authentication, checking
database reachability (SELECT 1): 200 `{ "status": "ready" }` when the
database answers, 503 `{ "status": "unavailable" }` otherwise. It SHALL NOT
expose data or error internals. Liveness (/healthz) remains unchanged.

### Scenario: database reachable
- **WHEN** /readyz is requested and the database answers the probe
- **THEN** the response is 200 `{ "status": "ready" }`

### Scenario: database unreachable
- **WHEN** /readyz is requested and the probe fails
- **THEN** the response is 503 `{ "status": "unavailable" }` with no internals
