# Delta — tenant-auth (NEW capability)

## ADDED Requirements

### Requirement: JWT authentication middleware
The system SHALL authenticate API requests with a signed HS256 JWT from the
`Authorization: Bearer` header, verified server-side with a secret from the
environment. The token SHALL carry a required `merchantId` claim and an
optional `subscriberId` claim (included now so the Part 2 subscriber flow
needs no auth redesign). On success the middleware SHALL expose
`req.auth = { merchantId, subscriberId? }` derived only from verified claims.

#### Scenario: valid token
- **WHEN** a request carries a correctly signed, unexpired token with a merchantId claim
- **THEN** the handler receives `req.auth` with the token's merchantId (and subscriberId when present)

#### Scenario: rejected token
- **WHEN** the header is missing, the signature is invalid, the token is expired, or the merchantId claim is absent
- **THEN** the response is 401 with a generic error body and the handler never runs

### Requirement: trusted scope only
The system SHALL derive tenant scope exclusively from verified auth claims;
client-supplied merchant or subscriber identifiers SHALL never influence
data access.

#### Scenario: client-supplied merchant id ignored
- **WHEN** a request includes a merchantId in query or body that differs from the token claim
- **THEN** data access uses the token's merchantId only
