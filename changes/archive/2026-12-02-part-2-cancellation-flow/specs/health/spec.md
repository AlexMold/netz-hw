# Delta — health

## ADDED Requirements

### Requirement: readiness endpoint
The system SHALL expose `GET /readyz` without authentication, checking
database reachability (SELECT 1): 200 `{ "status": "ready" }` when the
database answers, 503 `{ "status": "unavailable" }` otherwise. It SHALL NOT
expose data or error internals. Liveness (/healthz) remains unchanged.

#### Scenario: database reachable
- **WHEN** /readyz is requested and the database answers the probe
- **THEN** the response is 200 `{ "status": "ready" }`

#### Scenario: database unreachable
- **WHEN** /readyz is requested and the probe fails
- **THEN** the response is 503 `{ "status": "unavailable" }` with no internals
