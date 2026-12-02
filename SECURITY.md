# SECURITY.md

How the Part 1 bug class is prevented across the app, not just in the
fixed handler. Every claim cites code or a test that exists.

## The bug class, made structural

| Part 1 defect | Prevention | Where | Pinned by |
|---|---|---|---|
| SQL injection (concatenated `status`) | allowlist at the boundary, then `$1`/`$2` binding; SQL text is static | `src/validation.ts`, `src/repositories/orders.ts` | `tests/orders-route.test.ts` (payload → 400 before any query), `tests/orders-repo.test.ts`; verified against real Postgres with `log_statement=all` |
| silent cross-tenant leak (no `merchant_id`) | scope required by type **and** guarded at runtime; no scope-less access path | `src/repositories/scope.ts`, every repository | `tests/repos.test.ts` ("rejects missing, empty, whitespace, and inherited ids before any query") |
| broken endpoint (missing `await`, wrong shape) | `await` + row-shape validation before responding; fail closed with a generic 500 | routes + `src/validation.ts` | `tests/orders-route.test.ts`, `BUGS.md` |

No query in `src/` interpolates a value into SQL text (checked).

## Tenant scoping cannot be bypassed

- Scope comes **only from verified JWT claims**. A client-supplied
  `merchantId` is ignored (`tests/orders-route.test.ts`).
- `assertSubscriberScope` requires both ids and throws otherwise; every
  subscriber query binds merchant **and** subscriber **and** row id.
- A foreign id returns **404**, not 403 — no existence leak
  (`src/errors.ts`, D025).
- Structural, not per-route discipline → [ADR 0002](docs/adr/0002-structural-tenant-scoping.md).

## Authz model

HS256 via `jose`, algorithms pinned. Fixed contract (D018,
[ADR 0001](docs/adr/0001-subscriber-scoped-jwt.md)):

- `iss=zenith-api`, `aud=subscriber-client`; `exp` **and** `iat` required.
- Lifetime `exp − iat ≤ 24 h`; `iat ≤ now + 60 s` — a future `iat` would
  otherwise shrink the difference and bypass the cap.
- Ids match `/^[\w-]{1,64}$/` (zero-width rejected).
- `merchantId` required; `subscriberId` optional. A merchant-only token
  gets **403** on subscriber endpoints (`requireSubscriber`).
- Weak or missing secret fails fast (HS256 needs ≥ 256 bits).

## Secrets handling

- Configuration is environment-only. `.env` and `.env.*` are gitignored;
  `.env.example` holds placeholders. No secret has been committed.
- Nothing secret is in the web bundle. The dev token is minted by a
  one-shot compose service into a volume and served `no-store` (D028) —
  **dev-only**; production would use a real session, never a served token.
- The dev `JWT_SECRET` placeholder is not a production secret. Production
  needs a managed secret store and rotation.
- `docker-compose.yml` carries well-known **local dev** credentials
  (`postgres/postgres`, an anchored dev JWT secret) by design; every port
  is loopback-bound so they never face the network. They are not
  production secrets and must come from the environment/secret store in
  any deployed environment.

## OWASP Top 10 (2021) mapping

| Item | Posture here |
|---|---|
| A01 Broken Access Control | claim-derived scope, structural repository guard, 404 semantics, 403 for missing subscriber context |
| A02 Cryptographic Failures | pinned algorithm, secret-strength fail-fast, no secrets in Git. Residual: no TLS in the dev stack (loopback-bound), no rotation |
| A03 Injection | parameterised SQL + allowlist validation; no dynamic SQL text |
| A04 Insecure Design | invariants as pure domain functions inside one transaction serialized by `SELECT … FOR UPDATE`; two-layer idempotency ([ADR 0003](docs/adr/0003-two-layer-idempotency.md)) |
| A05 Security Misconfiguration | non-root API container, digest-pinned unprivileged nginx, loopback-only ports, same-origin proxy (no CORS surface) |
| A06 Vulnerable Components | lockfile-pinned dependencies. Residual: no automated CVE scan in the gate chain |
| A07 Identification & Auth Failures | token contract caps, generic 401. Residual: no rate limiting, no revocation list (the 24 h cap is the bound) |
| A08 Software & Data Integrity | lockfile, digest-pinned base image, ordered migrations tracked in `schema_migrations`, one transaction per file |
| A09 Logging & Monitoring | message-only logs (no values, no PII), `/healthz` + `/readyz`. Residual: no centralized alerting |
| A10 SSRF | no outbound request built from user input; the only proxy target is a fixed compose hostname |

## Residual risks (disclosed)

- No OS image CVE scan; `node:22-alpine` bases are tag-pinned (the nginx
  base is digest-pinned).
- No rate limiting or lockout; no token revocation.
- The idempotency namespace is merchant-wide (D020): a cross-subscriber
  key collision returns a generic 409. Accepted and documented.
- No database RLS. The compensating control is the repository layer
  (ADR 0002); RLS would be defense-in-depth.
- The dev-token bootstrap must never ship to production.

## What we would ship next

Managed secrets with rotation · RLS as a second layer · rate limiting and
token revocation · image/dependency scanning in CI · TLS and real session
auth · centralized logs with alerting.
