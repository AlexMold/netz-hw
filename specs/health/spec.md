# health — living spec

Verified behavior. Merged from the part-1-orders-fix change
(archive: `changes/archive/2026-12-02-part-1-orders-fix/`).

## Requirement: liveness endpoint
The system SHALL expose `GET /healthz` returning 200 `{ "status": "ok" }`
without authentication. It exists for the container healthcheck and SHALL
NOT expose data, touch the database, or sit behind auth. It is a liveness
probe only — readiness (DB reachability) is a separate Part 2 decision.

### Scenario: unauthenticated probe
- **WHEN** the container healthcheck (or any client) requests /healthz without a token
- **THEN** the response is 200 `{ "status": "ok" }` and no data access occurs

### Scenario: data routes stay guarded
- **WHEN** /v1/orders is requested without a token
- **THEN** the response is still 401 — the health endpoint changes no auth behavior
