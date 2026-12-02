# Ship security audit — Part 1 complete change (final tree)

reviewed: `d78eb51..39b50d0` (final tree `39b50d0`) | reviewedBy: security-auditor (ship) |
decisionLog: D001, D003, D004, D007, D008, D016 (load-bearing as named); D005, D011, D014, D015 read |
window: 2026-12-02 11:50Z–12:06Z |
recheckCondition: any commit after `39b50d0` that touches `src/`, `Dockerfile`, `.dockerignore`,
`docker-compose.yml`, `.env.example`, `.gitignore`, `package.json`, `package-lock.json`, `db/init.sql`;
a second data route or a new table; Part 2 write paths reusing the route catch block; a change to the
image base tags.

## Method

Read first: `proposal.md`, `tasks.md`, all three delta specs, `docs/decision-log.md`, `BUGS.md`,
`README.md`, `AGENTS.md`, and every prior security report in this folder (closed findings were not
re-opened; the integrated surface was re-probed). Read the full files at HEAD: `src/app.ts`,
`src/server.ts`, `src/db.ts`, `src/middleware/auth.ts`, `src/repositories/orders.ts`,
`src/routes/orders.ts`, `src/validation.ts`, `src/scripts/mint-token.ts`, `Dockerfile`,
`.dockerignore`, `docker-compose.yml`, `.env.example`, `.gitignore`, `package.json`,
`package-lock.json`, `db/init.sql`, `tsconfig.json`, `vitest.config.mts`, `tests/setup.ts`.

Bias: disprove. Probes ran against the shipped image, not the mocks.

- **Image identity.** The live stack runs `zenith-assessment-api:latest`. A rebuild from a clean
  export of HEAD `39b50d0` produced 8/8 identical `dist/src/*.js` hashes against the image. The
  judged tree is the served tree.
- **Live stack.** `api` on loopback `:3000`, `db` on loopback `:5432`, both healthy, three seed rows.
  Probes: curl, Python `urllib`, and a hand-rolled minter (node `crypto` only) able to emit token
  shapes a real signer refuses.
- **Scratch harness.** Two throwaway containers ran outside the repo tree: one with a dead database
  port (driver-error 500), one against a scratch Postgres whose `orders` columns are `text`
  (malformed-row 500). Both removed; the scratch network was removed; no scratch file remains.
- **Read-only on shared state.** The shared stack was not restarted, rebuilt or re-seeded. Row
  count and schema were re-read after the probes and match `db/init.sql`. No write request was sent.
- **Probe count.** ≈80 HTTP requests: 8 tenant×status cells, 4 client-scope cells, 21 hostile
  status values, 8 status shapes, 26 token/header shapes, 6 path/method variants, 5 body-parser
  cases, 2 oversized-header cases, 2 forced-500 branches.

## Security checks

| Check | Subject | Criterion | Requirement | State |
|---|---|---|---|---|
| S1 | Whole tracked tree (59 files), full history, image | No secret, key or token is committed; `.env` untracked; dev placeholders documented | required | evaluated — pass. Shape scan (private key, `AKIA`, `ghp_`, `sk-`, `xox`, signed-JWT prefix, `password=`) over all tracked files and over `git log -p --all`: no match. `.env` is untracked (`git check-ignore` confirms) and byte-identical to `.env.example` placeholders; `.env.example` is the only env file ever added. The compose `JWT_SECRET` is the documented dev placeholder (37 chars, README "Dev placeholder secrets" + compose comment). The image carries no `.env`, `.env.example` or compose file. |
| S2 | `src/validation.ts`, `src/repositories/orders.ts:26-29`, `src/routes/orders.ts:12` | User input never reaches SQL, a shell or a URL without parameterization or allowlist | required | evaluated — pass. One SQL site in `src/`, a static literal with `$1`/`$2`; 21 hostile status values and 8 hostile status shapes all returned 400 with `{"error":"invalid status parameter"}` before the repository. An injection-shaped `merchantId` claim (`"m-1' OR '1'='1"`) was bound as a value and returned `200 []`. No `child_process`, `exec`, `spawn`, `eval`, `fetch`, `axios` or `http.request` in `src/`; the only I/O is the pooled parameterized query. |
| S3 | `src/app.ts:49-54`, `src/middleware/auth.ts`, `src/routes/orders.ts:11`, `src/repositories/orders.ts` | Every data route carries a permission check; client-sent ids are never trusted; healthz exposes no data | required | evaluated — pass. The only data route is `GET /v1/orders`, and `requireAuth` runs first in its chain. Live: no token → 401; 26 hostile token/header shapes (HS512 confusion, `alg: none`, wrong secret, expired, no `exp`, string `exp`, array/object/number/empty/whitespace claims, truncated, duplicate header, `Basic`, no scheme) → 401 with a generic body. Client scope is ignored: `?merchantId=m-2`, `?merchantId[]=m-2`, `?subscriberId=s-9` and a JSON body `{"merchantId":"m-2"}` on an m-1 token still returned only `o-1`. Tenant×status matrix: m-1 → `o-2` (pending), `o-1` (paid), `[]`, `[]`; m-2 → `[]`, `o-3` (paid), `[]`, `[]`. `/healthz` → 200 `{"status":"ok"}`, static body, no database import in the handler, registered before the JSON parser and the router. |
| S4 | `src/routes/orders.ts:24-43`, `src/app.ts:35-38`, image logs | No PII, credentials or row values in logs; message-only on 500; path+code only on validation; no third-party data flow | required | evaluated — pass. Forced 500 on the dead-port image logged `orders query failed connect ECONNREFUSED 127.0.0.1:5999` — message only. Forced malformed rows logged `path`/`code` pairs only (`total_cents`/`invalid_type`, `id`/`too_small`); a grep of that log for `o-`, `12.5`, `exploded`, `m-1`, `999`, `postgres:postgres` returned nothing. Both 500 bodies were `{"error":"internal error"}`. After all ≈80 probes the shared api log holds one line, the startup banner, and no ids, amounts, JWTs or credentials. The changed code makes no outbound call; `jwtVerify` uses an opaque key, so `jku`/`x5u`/`kid` in a token cannot trigger a key fetch. |
| S5 | `package.json`, `package-lock.json`, installed trees, image | Dependencies pinned by the lockfile; `npm audit` clean | required | evaluated — pass. Lockfile v3, 240 entries, all with integrity hashes, 0 missing. `npm ci --omit=dev` from the lockfile alone installed exactly the 81 prod packages (`express` 5.3.0, `jose` 6.2.19, `pg` 8.23.1, `zod` 4.6.7). `npm audit`: 0 advisories prod, 0 advisories full. Image tree: 13.9 MB, 1624 files, no `typescript`, `vitest`, `esbuild` or `biome` binary; the remaining `@scope` entries are empty directories left by npm. No install-script package exists in the prod tree. Recorded accepted risk: base tags `node:22-alpine` / `postgres:16-alpine` are floating, digest pinning is a recorded production hardening step (task-4 F5). |
| S6 | `Dockerfile`, `.dockerignore`, `docker-compose.yml`, image inventory, live container | Loopback-only ports, non-root runtime, secrets and process docs excluded from the image | required | evaluated — pass. Host bindings are `127.0.0.1:3000` and `127.0.0.1:5432` only. Runtime is `uid=1000(node)` with `NODE_ENV=production`. Image contains only `dist/` (8 prod files, no `dist/tests`), `node_modules`, `package.json`, `package-lock.json`; absent: `.env`, `.env.example`, `changes/`, `docs/`, `tests/`, `db/`, `src/`, every `*.md`. `.dockerignore` covers all of those. The init script is mounted `:ro` into the db container only. |

### Row 7 — repo hygiene (not one of S1–S6)

| Check | Subject | Criterion | Requirement | State |
|---|---|---|---|---|
| S7 | `changes/part-1-orders-fix/reviews/task-5-test-engineer.md:100` | Shared artifacts contain no harness/session metadata | optional | failed — one stray footer line (`Navigation: origin […](cmux://workspace/…/surface/…); return with /cmbk or Ctrl+Alt+B`) was committed with that review report. It exposes local tooling names and two session UUIDs, and it is a live deep link into the author's local harness. No credential, no data, nothing exploitable, but it is not deliverable content and the repo rule is code plus deliverable docs only. One-line deletion before the repo is shared. Secondary, read-only observation: internal approval-tool ids (`pn-6801be`) appear in `docs/decision-log.md` D005 and `tasks.md`; that is provenance already reviewed by earlier gates and is left alone. |

## State change during the audit (outside the judged range)

At 12:06Z, while this report was being written, the working tree gained uncommitted edits from a
concurrent ship reviewer: `src/db.ts` (+7 lines), `tests/db.test.ts` (new), `README.md`,
`changes/part-1-orders-fix/specs/tenant-auth/spec.md`, `tasks.md`, `docs/decision-log.md` (D017).
None of these are in `39b50d0` and none are in the audited image.

The only security-relevant line is `src/db.ts`: a `pool.on("error")` listener logs
`err.message` only. That matches S4's message-only rule and closes a process-death path that is
outside the query catch block. I did not run it against a container, and I did not audit the new
test. Treat the verdict as applying to `39b50d0`; re-run S4 and S6 after the remediation commit
lands (the recheck condition above already covers it). The docs edits remove a log claim that was
broader than the code ("or the logs") and add D017; that is consistent with S4's evidence.

## Known accepted state (not findings)

- Dev placeholder `JWT_SECRET` in `docker-compose.yml` is a placeholder, documented in the README and in the file; the compose stack is loopback-bound.
- `X-Powered-By: Express` is emitted; no `X-Content-Type-Options` and no `Cache-Control: no-store`. Recorded by the task-7 audit as pre-existing, low priority.
- No `iss`/`aud` and no maximum token lifetime: a 10-year token is accepted (live-confirmed). Recorded deferral for the Part 2 auth amendment.
- Zero-width and whitespace-padded `merchantId` claims: trimmed, then matched against no rows (`200 []`). Fail-closed on data; claim-shape rule recorded for Part 2.
- Unknown paths and non-GET methods fall through to Express's default 404 HTML (path is HTML-encoded, no data, no stack).
- No rate limiting and no pagination: recorded in the README's "What we would ship next".

## Verdict

**DEGRADE** — all six required checks are `evaluated` and green; nothing on the served surface is
exploitable. The verdict is not PASS on one optional finding: S7, a harness navigation footer
committed inside a review report. Remove that line, then ship.

## Decision-log rows checked

- D001 (HS256 JWT, `merchantId` required, `subscriberId` optional): implemented; algorithm pinned; live 401 on HS512 confusion, `alg: none` and forged signatures.
- D003 (repository requires `merchantId`, runtime guard): single SQL site, own-property + trimmed guard, scope taken only from verified claims.
- D004 (validate both boundaries, fail closed): allowlist at the request edge, row schema at the response edge; malformed row → generic 500.
- D007 (error contract, details server-side only): live 400/401/413/415/500 bodies are generic; logs hold message, or path+code, only.
- D008 (business invariants in domain code, transactional writes): no Part 1 surface implements or conflicts with it; the read path performs no write and no serialization. Part 2 owns it.
- D016 (`/healthz` auth-free liveness, no data, no DB): live-verified; data route stays 401 without a token.
- Read for consistency: D005 (jose/zod/pg pinned and audited), D011 (read path bypasses the service layer as commented), D014 (one-command compose, non-root, loopback), D015 (`validation.ts` placement).