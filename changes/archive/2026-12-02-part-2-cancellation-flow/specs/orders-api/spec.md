# Delta — orders-api

## MODIFIED Requirements

### Requirement: tenant-scoped order listing
The system SHALL expose `GET /v1/orders?status=<status>` returning only the
authenticated merchant's orders, via a parameterized query that always binds
`merchant_id` from trusted auth. The listing SHALL be bounded (LIMIT 100,
documented assumption) and stably ordered (ORDER BY id).

#### Scenario: scoped result
- **WHEN** merchant A requests orders with a valid status
- **THEN** the response contains only rows whose merchant_id equals A's authenticated merchantId, at most 100, ordered by id

#### Scenario: injection attempt
- **WHEN** status contains SQL metacharacters (e.g. `' OR '1'='1`)
- **THEN** the value is rejected by validation (400) and never reaches SQL text
