# Delta — orders-api (NEW capability)

## ADDED Requirements

### Requirement: tenant-scoped order listing
The system SHALL expose `GET /v1/orders?status=<status>` returning only the
authenticated merchant's orders, via a parameterized query that always binds
`merchant_id` from trusted auth.

#### Scenario: scoped result
- **WHEN** merchant A requests orders with a valid status
- **THEN** the response contains only rows whose merchant_id equals A's authenticated merchantId

#### Scenario: injection attempt
- **WHEN** status contains SQL metacharacters (e.g. `' OR '1'='1`)
- **THEN** the value is rejected by validation (400) and never reaches SQL text

### Requirement: request input validation
The system SHALL require `status` to be a single string from the allowlist
`pending | paid | refunded | cancelled` (documented assumption). Anything
else — missing, empty, array, object, unknown value — SHALL produce 400.

#### Scenario: invalid status
- **WHEN** status is absent, empty, repeated, non-string, or outside the allowlist
- **THEN** the response is 400 with a generic validation error and no query runs

### Requirement: scoped repository layer
All order data access SHALL go through a repository whose scope parameter
requires `merchantId` at the type level and guards it at runtime; no
scope-less query path SHALL exist.

#### Scenario: missing scope
- **WHEN** repository code attempts a call without merchantId
- **THEN** it fails to type-check, and the runtime guard throws before any query

### Requirement: failure handling
The handler SHALL await the query and wrap data access in try/catch; any
database failure SHALL produce a generic 500 JSON body with no SQL, stack
trace, or driver internals.

#### Scenario: database rejects
- **WHEN** the pool query rejects
- **THEN** the response is 500 `{ "error": ... }` with a generic message; details are logged server-side only

### Requirement: response row validation
Rows returned by the database SHALL be shape-validated (id: non-empty string,
total_cents: integer, status: allowlist member) before serialization; a
malformed row SHALL fail closed with a generic 500.

#### Scenario: malformed row
- **WHEN** the database returns a row with a wrong type or unknown status
- **THEN** the response is 500 and the malformed data never reaches the client

#### Scenario: empty result
- **WHEN** the merchant has no orders with the requested status
- **THEN** the response is 200 `{ "orders": [] }`
