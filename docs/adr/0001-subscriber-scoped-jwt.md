# 0001. Subscriber-scoped signed JWT for tenant auth

Date: 2026-12-02

## Context

Multi-tenant commerce slice. The provided auth context carries only
`merchantId`; the Part 2 cancellation flow is subscriber-started. The
reviewer left the auth model to us (both subscriber-scoped and
merchant-on-behalf acceptable) with one non-negotiable: every query scoped
to merchant AND subscriber, server-side, from trusted auth — never a
client-supplied id.

## Decision

HS256 signed JWT verified with jose (D001). Required claims: non-empty
trimmed `merchantId`, numeric `exp` (no eternal tokens). Optional
`subscriberId` included now so Part 2 needs no auth redesign. Algorithm
pinned to HS256 (no alg-confusion acceptance). Secret ≥ 32 characters,
fail-fast at import. Identical generic 401 on every failure; scope derived
only from verified claims. Dev-only minter refuses NODE_ENV=production.

## Consequences

Easier: stateless auth, no session store; Part 2 subscriber flow plugs into
the existing token schema; tenant scoping becomes structural (see ADR 0002).
Harder: secret rotation requires a restart (no kid/JWKS yet); iss/aud and a
max token lifetime are deferred to the Part 2 auth amendment (recorded in
the change tasks, not silent); the documented dev placeholder secret must be
replaced in any real deployment.
Reopen condition: a second token class (merchant-on-behalf) or a rotation
requirement appears → amend D001 with a superseding row.
