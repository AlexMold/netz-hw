# tenant-auth — living spec

Verified behavior. Merged from the part-1-orders-fix change
(archive: `changes/archive/2026-12-02-part-1-orders-fix/`) and amended by
the part-2-cancellation-flow change (archive:
`changes/archive/2026-12-02-part-2-cancellation-flow/`, D018 + the
future-iat rule).

## Requirement: JWT authentication middleware
The system SHALL authenticate API requests with a signed HS256 JWT from the
`Authorization: Bearer` header (scheme case-insensitive per RFC 7235),
verified server-side with a secret from the environment. The secret SHALL be
at least 32 characters; a missing or short secret fails fast at import. The
token SHALL carry: required `iss` and `aud` claims (fixed expected values);
a required `merchantId` claim matching `/^[\w-]{1,64}$/` (trimmed;
whitespace-only, zero-width, or otherwise non-matching ids rejected); a
required numeric `exp` claim with `exp − iat ≤ 24h` (no eternal or
over-long tokens) and an `iat` no further than 60 seconds in the future
(clock-skew allowance; a future `iat` would otherwise shrink `exp − iat`
and bypass the cap); and an optional `subscriberId` claim matching the same
format (non-string values dropped). Verification SHALL pin the algorithm to
HS256. On success the middleware SHALL expose
`req.auth = { merchantId, subscriberId? }` derived only from verified
claims; every failure SHALL answer an identical generic 401 without
details, and the handler SHALL never run.

### Scenario: valid token
- **WHEN** a request carries a correctly signed, unexpired HS256 token with iss/aud, a format-valid merchantId, and lifetime ≤ 24h
- **THEN** the handler receives `req.auth` with the token's merchantId (and subscriberId when present and format-valid)

### Scenario: rejected token
- **WHEN** the header is missing or non-Bearer, the signature is invalid, the algorithm is not HS256, the token is expired or lacks exp, iss/aud are missing or wrong, lifetime exceeds 24h, `iat` is more than 60s in the future, or merchantId is absent/non-string/empty/whitespace-only/format-invalid (including zero-width characters)
- **THEN** the response is 401 with a generic error body and the handler never runs

### Scenario: future-dated issuance
- **WHEN** a correctly signed token carries `iat` 30 days in the future with `exp` one hour after it (so `exp − iat` is within the cap)
- **THEN** the response is 401; an `iat` inside the 60s skew allowance is accepted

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
