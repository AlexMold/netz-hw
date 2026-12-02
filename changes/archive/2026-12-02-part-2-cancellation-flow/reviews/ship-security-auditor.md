reviewed: 317e944..0ad4e5c | reviewedBy: security-auditor | decisionLog: D001, D003, D004, D007, D008, D011, D014, D016, D017, D018, D020, D021, D024, D025, D026, D027, D028, D030, D032, D033 | window: 2026-12-02T13:38Z–13:46Z | recheckCondition: diff changed / gates re-run / spec amended

# Ship security audit — part-2-cancellation-flow

## Checks

| # | Subject | Requirement | State | Verdict |
|---|---------|-------------|-------|---------|
| S1 | secrets, keys or tokens in the diff | required | evaluated | PASS |
| S2 | user input to SQL, shell or URL | required | evaluated | PASS |
| S3 | permission checks on new endpoints and data; client-sent ids validated | required | evaluated | DEGRADE |
| S4 | PII or credentials in logs; data to third parties | required | evaluated | PASS |
| S5 | new dependencies pinned; known CVE check | required | evaluated | DEGRADE |
| S6 | file and network surfaces validated | required | evaluated | PASS |

## Findings

### F1 S3 DEGRADE (low) — the token lifetime cap does not hold for a future `iat`

The middleware checks `exp - iat > MAX_LIFETIME_S`. A token with `iat` in the future makes this difference small. The token then stays valid until `exp`.

Where: `src/middleware/auth.ts:58-60`.

Evidence: a probe token with `iat` = now + 30 days and `exp` = now + 31 days returned 200 on `GET /v1/subscriptions/sub-1`. A token with a 60-day window behaved the same. A token with a 48-hour lifetime and a past `iat` returned 401, so the test covers only the past-`iat` case (`tests/auth.test.ts:188`).

Impact: the tenant-auth delta and README state the cap "exp − iat ≤ 24h". The cap is bypassable by the holder of the signing secret. An outside attacker gains nothing, because signing already implies full access. The defect weakens the control against a faulty issuer clock or a stolen issuing service.

Fix: reject `iat` greater than the current time plus a 60-second skew allowance.

### F2 S3 DEGRADE (low) — the idempotency key scope is merchant-wide, the replay lookup is subscriber-scoped

`UNIQUE (merchant_id, idempotency_key)` covers the whole merchant (`db/migrations/002_expand.sql:27`). `getAttemptByKey` also filters `subscriber_id` (`src/repositories/attempts.ts:62`). Subscriber A uses a key; subscriber B of the same merchant sends the same key. B's lookup finds nothing, B's claim hits the unique constraint (23505), and the catch block finds nothing in B's scope and rethrows.

Evidence: with a second subscriber of merchant `m-1`, the accept with the key already recorded by `m-1`/`s-1` returned `500 {"error":"internal error"}`. The retry of the same subscriber returned 200.

Impact: two subscribers of one merchant share one key namespace. A client with predictable keys fails with 500 instead of 200 or 409. The response is generic and leaks no other subscriber's data.

Fix: make both sides use one scope — add `subscriber_id` to the unique index and keep the scoped lookup.

### F3 S5 DEGRADE (low) — the new base image is not pinned by digest and no image scan is recorded

`Dockerfile.web:15` uses `nginxinc/nginx-unprivileged:1.29-alpine`. The tag moves with each patch release, so a rebuild of this commit can ship different OS packages. No image scan result is recorded in the repository. The JavaScript trees are clean: `npm audit` reports 0 vulnerabilities for the root tree and for `web/`.

Fix: pin the image by digest and record one image scan result in the repository.

### F4 S3 DEGRADE (low) — the replay path ignores the attempt id in the path

`acceptOffer` calls `getAttemptByKey` before it reads the attempt named in the path (`src/services/cancellation.ts:232`). A keyed request to another attempt id returns the stored outcome of the key's attempt with 200.

Evidence: a token for `m-1`/`s-1` sent accept to the attempt id of another subscriber with its own recorded key and received 200 with its own attempt. The lookup is subscriber-scoped, so no other subscriber's row is returned.

Impact: the path id is not validated on the replay path. No data crosses the subscriber boundary.

Fix: answer 409 when the stored attempt id differs from the path id.

## Probes run (read-only, against the compose stack)

- No token, wrong signature, wrong `iss`, wrong `aud`, HS512, 48-hour lifetime, zero-width `merchantId` → 401 on every case.
- A valid merchant-only token → 403 `subscriber context required` on `GET /v1/subscriptions/:id` and on the cancellation routes.
- Foreign subscription and foreign attempt id (`m-2`/`s-2` → `sub-1`, `m-1`/`s-2` → `sub-1`, and every cancellation action on a foreign attempt) → 404 with a generic body.
- Accept without `Idempotency-Key` → 400; key over 128 characters → 400; unknown offer id → 409; offer id of another merchant → 409.
- Extra body fields (`merchantId`, `subscriberId`) → ignored; scope stays the token's scope (200).
- `?status=' OR '1'='1` → 400; SQL text in `:id` → 404; 200-character `:id` → 400. All 24 query call sites are parameterized; no SQL string interpolation exists.
- Concurrency probe: 30 parallel `start` requests returned one attempt; one open row.
- Web surface: `/dev-token.json` returns JSON; `/devtoken/dev-token.json`, `/.env` and a traversal path return the SPA `index.html` (no file access). The served bundle contains no signing secret.
- Demo video: 10 frames inspected at 1.2 fps, plus a strings scan of the container. The frames show the page only, with seeded demo data. No token, path, username or browser chrome appears.
- Dependency audit: `npm audit` → 0 vulnerabilities in the root tree and in `web/`.
- Demo state reset after the probes; `sub-1` is active with discount 0 and zero attempts.

## Accepted residual risks (not findings)

- `/dev-token.json` serves a valid 24-hour subscriber token without authentication. The stack binds to loopback only, the file is dev-only, and D028 records the production replacement.
- The `dev-token` service runs as root to write the fresh volume. It runs one mint command, mounts no host path, and the web container mounts the volume read-only.
- No rate limiting and no CSP; README lists both as "would ship next".

## Verdict

**DEGRADE.** No required check fails: tenant and subscriber scoping hold on every new query and route, all SQL is parameterized, no credential reaches a log, and the diff carries no secret. Four low findings remain open; F1 and F2 are cheap fixes in the same file and the same migration. Recheck S3 and S5 after the fixes.