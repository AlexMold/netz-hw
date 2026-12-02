reviewed: 317e944..464945d | reviewedBy: security-auditor (recheck cycle 1) | decisionLog: D001, D003, D004, D008, D018, D020, D025, D028, D032, D035, D036 | window: 2026-12-02T13:57Z–14:05Z | recheckCondition: diff changed / gates re-run / spec amended

# Ship security audit — recheck cycle 1 — part-2-cancellation-flow

## Checks

| # | Subject | Requirement | State | Verdict |
|---|---------|-------------|-------|---------|
| S1 | secrets, keys or tokens in the diff | required | evaluated | PASS |
| S2 | user input to SQL, shell or URL | required | evaluated | PASS |
| S3 | permission checks on new endpoints and data; client-sent ids validated | required | evaluated | PASS |
| S4 | PII or credentials in logs; data to third parties | required | evaluated | PASS |
| S5 | new dependencies pinned; known CVE check | required | evaluated | DEGRADE |
| S6 | file and network surfaces validated | required | evaluated | PASS |

## Prior findings — recheck result

| Finding | Claim | Result | Evidence |
|---|---|---|---|
| F1 | future `iat` bypasses the 24h cap | closed | `iat` now+30d → 401; now+2d with a 30-day window → 401; skew now+30s → 200; now+90s → 401; past `iat` with a 48h life → 401 |
| F2 | merchant-wide key plus subscriber-scoped replay answers 500 | closed, residual risk recorded below | second subscriber of `m-1` sends a key owned by the first → 409 `{"error":"conflict"}`; its attempt stays `started` with a null key |
| F3 | base image not pinned, no scan | partially closed | `Dockerfile.web:16` pins the digest; the local `1.29-alpine` image reports the same digest and label `1.29.8-alpine`; no OS scan → F5 |
| F4 | replay path ignores the attempt id in the path | closed | key of one attempt sent to a second attempt → 409; the same key sent to a random id → 409; a foreign attempt id → 404 |

## Findings

### F5 S5 DEGRADE (low) — no OS package CVE evidence for the shipped images; the api runtime base stays tag-pinned

The web runtime base is now digest-pinned. The two build stages and the api runtime stage still use the `node:22-alpine` tag. The repository records no OS package scan for any image.

Where: `Dockerfile:2`, `Dockerfile:11`, `Dockerfile.web:2`, `Dockerfile.web:16`.

State: `npm audit` returns 0 vulnerabilities in the root tree and in `web/` (recheck run 2026-12-02T14:00Z). The web digest resolves to the tag it names, so the pin is honest. The OS layer of `nginxinc/nginx-unprivileged` and `node:22-alpine` passes no known-CVE check.

Impact: a rebuild of this commit ships OS packages nobody audited. The api image is the shipped runtime for the assessment, so the gap touches a delivered artifact.

Recorded: `changes/part-2-cancellation-flow/tasks.md`, section "Fix S5-F3", states that the OS scan and the node build-base pins are not done and are "would ship next". The commit message `464945d` repeats it. Do not hide it and do not claim a scan.

Fix (next cycle, optional): run one scanner over both images and record the result. Pin the api runtime base by digest.

## Probes run (read-only, compose stack, own temporary rows)

- Auth matrix on `GET /v1/subscriptions/:id`, `POST /v1/subscriptions/:id/cancellation` and `GET /v1/cancellation-attempts/:id/offers`: merchant-only token → 403 on all three; wrong `iss` → 401; wrong `aud` → 401; zero-width `merchantId` → 401; `alg: none` → 401; `merchantId` `m-1` with subscriber claim `s-2` (belongs to `m-2`) → 404 on all three.
- Lifetime: see the F1 row. Code: `src/middleware/auth.ts:53-65`.
- Replay: fresh key → 200 `replayed:false`; same key on the same attempt → 200 `replayed:true`; 6 parallel accepts with one key → 6×200 (1 apply, 5 replays) and one effect on the subscription.
- Attempt binding: key of attempt A sent to attempt B of the same subscriber → 409; the same key sent to a random id → 409; the key of subscriber A sent to an attempt of subscriber B → 404.
- Cross-subscriber key collision: subscriber B sends a key owned by subscriber A of the same merchant → 409, generic body, B's attempt unchanged (`started`, null key). No other subscriber's row appears in any response.
- Concurrency: 5 parallel starts on one subscription → 5×200, one attempt id, one open row (`count(*) = 1`).
- Input: 129-character `Idempotency-Key` → 400; missing key → 400; SQL text in `:id` → 404. All new queries bind values as parameters (`src/repositories/attempts.ts:11-105`); no interpolation exists.
- Web surface on port 8081: `/dev-token.json` → 200 JSON; `/devtoken/dev-token.json`, `/.env`, a traversal path and `/dev-token.json.bak` → the SPA `index.html`; the served bundle holds no secret string; `/v1/orders` through the proxy without a token → 401.
- Logs: `docker logs` of the api container shows message-only lines. No token, id or email appears. `src/` logs codes and paths only.
- Third parties: no external URL exists in `web/` or `web/nginx.conf`. No telemetry.
- Probe rows removed. `sub-1` is `active`, discount 0, no attempts. The tracked tree is clean.

## Observations (no finding)

- The future-`iat` rule is not in the delta. `src/middleware/auth.ts:65` rejects `iat > now + 60s`; `changes/part-2-cancellation-flow/specs/tenant-auth/spec.md` line 26 lists no such reason. Add it at converge.
- A narrow window can still answer 409 to a same-key duplicate. The pre-lock status check at `src/services/cancellation.ts:265` runs after the cheap lookup (line 246) and before the lock. A winner that commits between those two reads makes the duplicate fail. A live probe did not reproduce it in the 6-way race. No data crosses a scope.

## Accepted residual risks

- `/dev-token.json` serves a valid 24h subscriber token without authentication (D028). Loopback only, dev-only, production replacement recorded.
- The `dev-token` service runs as root for one mint command and mounts no host path; the web container mounts the volume read-only.
- The idempotency key namespace is merchant-wide (D020). A subscriber can learn that a key exists inside the merchant (409 against 200/404) and can block a key it guesses. Both need a guess of an opaque key of up to 128 characters and stay inside one merchant.
- No rate limiting and no CSP. README lists both as "would ship next".

## Verdict

**DEGRADE.** Three of the four prior findings are closed and live-verified. No required control fails: scoping holds on every new path, every query is parameterized, no credential reaches a log, and the diff carries no secret. One low finding remains: the shipped images have no OS CVE evidence, and it is recorded as residual. Recheck S5 after a scan.