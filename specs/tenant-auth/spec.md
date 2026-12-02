# tenant-auth — living spec

Verified behavior. Merged from the part-1-orders-fix change
(archive: `changes/archive/2026-12-02-part-1-orders-fix/`).

## Requirement: JWT authentication middleware
The system SHALL authenticate API requests with a signed HS256 JWT from the
`Authorization: Bearer` header (scheme case-insensitive per RFC 7235),
verified server-side with a secret from the environment. The secret SHALL be
at least 32 characters; a missing or short secret fails fast at import. The
token SHALL carry a required non-empty `merchantId` claim (trimmed;
whitespace-only rejected), a required numeric `exp` claim (tokens without
expiry are rejected), and an optional `subscriberId` claim (trimmed;
non-string values dropped) included now so the Part 2 subscriber flow needs
no auth redesign. Verification SHALL pin the algorithm to HS256. On success
the middleware SHALL expose `req.auth = { merchantId, subscriberId? }`
derived only from verified claims; every failure SHALL answer an identical
generic 401 without details, and the handler SHALL never run.

### Scenario: valid token
- **WHEN** a request carries a correctly signed, unexpired HS256 token with a merchantId claim and exp
- **THEN** the handler receives `req.auth` with the token's trimmed merchantId (and subscriberId when present)

### Scenario: rejected token
- **WHEN** the header is missing or non-Bearer, the signature is invalid, the algorithm is not HS256, the token is expired or lacks exp, or the merchantId claim is absent/non-string/empty/whitespace-only
- **THEN** the response is 401 with a generic error body and the handler never runs

### Scenario: weak secret
- **WHEN** JWT_SECRET is unset or shorter than 32 characters
- **THEN** the module throws at import (fail fast), never runs with a silent weak key

## Requirement: trusted scope only
The system SHALL derive tenant scope exclusively from verified auth claims;
client-supplied merchant or subscriber identifiers SHALL never influence
data access.

### Scenario: client-supplied merchant id ignored
- **WHEN** a request includes a merchantId in query or body that differs from the token claim
- **THEN** data access uses the token's merchantId only
