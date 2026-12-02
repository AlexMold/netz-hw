# Task 5 / Fix T2 — security recheck, cycle 1/3

reviewed: `3a88651` (range `73c3aea..3a88651`) | reviewedBy: security-auditor |
cycle: 1/3 | decisionLog: D001, D004, D007 (load-bearing); D002, D003, D005, D011, D014 read |
window: 2026-12-02 10:56Z–11:01Z |
recheckCondition: task 7 mounts `requireAuth` on `/v1/orders`; any change to `src/middleware/auth.ts`,
`src/scripts/mint-token.ts`, the `JWT_SECRET` rule, or the scheme parser; Part 2 adds a second token
class (prior finding F3 must be closed before that).

## Method

Read first: `changes/part-1-orders-fix/tasks.md` (entry "Fix T2 (cycle 1)"),
`changes/part-1-orders-fix/reviews/task-5-security-auditor.md`, `docs/decision-log.md`,
the fix diff, `src/middleware/auth.ts`, `src/scripts/mint-token.ts`, `tests/auth.test.ts`,
`tests/bootstrap.test.ts`, `tests/setup.ts`, `.env.example`, `docker-compose.yml`.

Bias: disprove the claim. The changed middleware and mutations of it were copied read-only to a
throwaway harness outside the repo tree. The harness linked the repo `node_modules`, so `jose`,
`express` and `supertest` are the shipped versions. Raw HTTP probes used a plain socket, not
supertest, so duplicate and malformed headers reach the app byte for byte. Every mutation below
ran against a copy; no repo file was edited. The harness was deleted after the run. The shared
stack was read with `curl` only and was left running.

Gates (executed, review only):

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0; 1 info on `src/routes/orders.ts` (accepted snapshot, task 7) |
| `npm run build` | exit 0 |
| `npm test` | exit 0; 3 files, 23 tests passed (was 16) |
| `git status --short` | no modified file; one untracked review report from another persona |

Mutation proof (copies of `src/middleware/auth.ts`, probe re-run):

| Mutation | Expected test failure | Observed |
|---|---|---|
| remove `algorithms: ["HS256"]` | HS512 test | HS512 with the same secret → 200 |
| remove `.trim()` on `merchantId` | whitespace test | `{"merchantId":"   "}` → 200 |
| revert to `startsWith("Bearer ")` | lowercase test | `bearer <valid>` → 401 |

Each mutation turns a shipped test red. The three new guards are non-vacuous.

## Security checks

| Check | Subject | Criterion | Requirement | State |
|---|---|---|---|---|
| S1 | Tracked tree at `3a88651` | No real secret, key or token is committed; every committed secret value is a documented dev placeholder | required | evaluated — pass: `JWT_SECRET` is read from env only (`src/middleware/auth.ts:20`, `src/scripts/mint-token.ts:14`); the only committed values are `dev-only-placeholder-secret-change-me` (37 chars) in `.env.example` and `docker-compose.yml`, `test-secret-placeholder-32-chars-min` (36 chars) in `tests/setup.ts`, and a 34-char throwaway key in `tests/auth.test.ts`; `git grep` for private-key/AWS/GitHub/Slack/`sk-` shapes finds nothing; `git ls-files` lists `.env.example` only; `.env` and `.env.*` are ignored with the `!.env.example` negation |
| S2 | `src/middleware/auth.ts:44-49` | A blank scope id never reaches `req.auth` | required | evaluated — pass: `" "`, `"   "`, `"\t"`, `"\n"`, NBSP and U+3000 → 401; padded ids are normalized (`" m-1 "` → `m-1`); `""` and every non-string type → 401. Residual for characters `trim()` does not cover: prior finding N1 |
| S3 | `src/middleware/auth.ts:30-33` | The auth scheme is parsed case-insensitively, and a scheme prefix that merely starts with "Bearer" is rejected | required | evaluated — pass: `bearer`, `BEARER`, `bEaReR` accepted; `Bearerx`, `bearerx`, `BearereyJ...`, `Basic`, `Token`, `Bearer` with no credentials, `Bearer ` + empty → 401; tab between scheme and token → 401 (RFC 7235 allows SP only, fail-closed) |
| S4 | `src/middleware/auth.ts:20-22`, `src/scripts/mint-token.ts:14-17` | `JWT_SECRET` shorter than 32 characters fails fast, with the same rule in the verifier and the minter | required | evaluated — pass: unset, empty and 31 chars throw at import; 32 chars import; the minter rejects unset and `too-short`; both read the same env value and encode it with `TextEncoder`, so a minted token verifies. The rule counts UTF-16 units, and UTF-8 never yields fewer bytes than units, so the guard cannot accept a key under 32 bytes. A 32-unit key of 2-byte characters is rejected although it is 32 bytes — stricter than RFC 7518, fail-closed, no security loss |
| S5 | `src/scripts/mint-token.ts:11-13` | The dev minter refuses to run in production | required | evaluated — pass: `NODE_ENV=production` → exit 1, message `mint-token is a dev-only tool; refusing to run in production`. Case-variant bypass: prior finding N3 |
| S6 | `tests/auth.test.ts:111-118` | The HS256 pin has a regression test (prior finding F1) | required | evaluated — pass: HS512 signed with the correct secret → 401 in the probe and in the test; removing the pin makes the test fail, so the test carries the property |
| S7 | Whole acceptance surface | The fix changes no other acceptance rule: alg pinned, `exp` required and numeric, claims narrowed, one generic 401, `getAuth` fail-closed | required | evaluated — pass: `alg=none` (hand-forged, empty and junk signature), HS384, HS512, truncated signature, swapped payload, uppercased token, expired, `exp` absent, `exp` as string, `null`, `0`, negative → 401 with `{"error":"unauthorized"}`; `merchantId` as number/boolean/null/array/object → 401; non-string `subscriberId` dropped; `__proto__` claim ignored and `Object.prototype` unchanged; five distinct failure modes return one identical status, body and headers; `getAuth` without the middleware → 500 `{"error":"internal error"}` |
| S8 | `changes/part-1-orders-fix/tasks.md` | Prior finding F3 (`iss`/`aud`, maximum lifetime) is deferred in writing, not silently | required | evaluated — pass: "Deferred (recorded, not silent): iss/aud + max token lifetime → decide before Part 2 (security F3)". Probe confirms the state is unchanged as recorded: `exp` 10000 days out → 200, `exp: 1e308` → 200 |
| S9 | `tasks.md` task 8, prior finding F4 | The README warning for the published dev secret is carried to task 8 | required | evaluated — pass: task 8 acceptance names "Security carry (task-5 F4): warn that compose/.env.example JWT_SECRET is a dev placeholder and must be replaced in any real deployment". Probe confirms the exposure is still live and now measurable: a token signed with the committed placeholder verifies against the running api (`curl` to `/v1/orders` is still unauthenticated until task 7) |
| S10 | Changed files | The fix adds no sink: no SQL, shell, URL or file path takes a new input | required | evaluated — pass: the diff touches a header string, three claim strings and one env string; no query, no `child_process`, no `fetch`, no path; the minter writes argv into signed claims only, and `--ttl` stays integer-checked (`src/scripts/mint-token.ts:27-30`) |
| S11 | File and network surfaces of the changed code | Uploads, path handling and outbound calls are validated, or none exist | notApplicable — the changed surface reads one header, the env and argv; no file, no upload, no outbound call |
| S12 | `src/middleware/auth.ts:32,45` | The header value is always a string, so the new `slice`/`toLowerCase` chain cannot throw a 500 | required | evaluated — pass: raw socket with two `Authorization` headers yields `typeof req.headers.authorization === "string"`; Node keeps the first header, so valid-then-junk → 200 and junk-then-valid → 401; no array reaches the app; `"bearer "` must match before `slice(7)`, so the token slice is always in range |

## Attack probes

Harness: `requireAuth` on one route. "401" below means `401 {"error":"unauthorized"}`.

| Probe | Expected | Observed |
|---|---|---|
| `bearer` / `BEARER` / `bEaReR` + valid token | 200 | 200 (all three, supertest and raw socket) |
| `Bearerx <token>`, `bearerx <token>`, `Bearer<token>` (no space) | 401 | 401 |
| `Bearer` alone, `Bearer `, `Bearer  `, `Bearer\t<token>`, `Bearer  <token>` | 401 | 401 all |
| `Basic <token>`, `Token <token>`, uppercased token | 401 | 401 |
| duplicate `Authorization` (valid first / junk first) | one string, first wins | 200 / 401, type `string` |
| `merchantId` = `" "`, `"   "`, `"\t"`, `"\n"`, NBSP, U+3000 | 401 | 401 all (prior F2 closed) |
| `merchantId` = `" m-1"`, `"m-1 "`, `"  m-1  "` | 200 as `m-1` | 200 `{"merchantId":"m-1"}` |
| `merchantId` = `""` | 401 | 401 |
| `merchantId` as 0/42/`true`/`null`/`["m-1"]`/`{m:1}` | 401 | 401 all |
| `merchantId` = U+200B (zero-width space) | 401 if the scope must be non-blank | **200 `{"merchantId":"\u200b"}`** → N1 |
| `merchantId` = `"\u0000"`, `"m\u0000-1"` | no crash | 200 with the raw value → N1 (NUL fails later at the DB boundary) |
| `subscriberId` = `" "`, `42`, `null`, `["s-1"]`, `{a:1}` | dropped | dropped (200, `{merchantId}` only) |
| `subscriberId` = `" s-1 "` | 200 as `s-1` | 200 `{"merchantId":"m-1","subscriberId":"s-1"}` |
| `subscriberId` = U+200B | dropped | **200 with `subscriberId:"\u200b"`** → N1 |
| payload `__proto__` claim | ignored | ignored; `Object.prototype` unchanged |
| HS384, HS512 with the same secret | 401 | 401, 401 |
| `alg=none` hand-forged (empty sig, junk sig) | 401 | 401, 401 |
| `crit: ["exp"]` header with junk signature | 401 | 401 |
| signature truncated / payload swapped / token uppercased | 401 | 401 all |
| `exp` absent / expired / string / `null` / `0` / `-1` | 401 | 401 all |
| `exp` +10000 days / `exp: 1e308` | 401 when lifetime is bounded | 200, 200 → prior F3, deferred in writing |
| token 5 KB / 16 KB | verify or reject cheaply | 200 / 431 (Node header cap) |
| import with `JWT_SECRET` unset / `""` / 31 chars | throw | throw `JWT_SECRET must be set and at least 32 characters` |
| import with 32 ASCII chars / 32 spaces / 32×`"a"` / 16 surrogate pairs | import | import (length rule only → N2) |
| import with 16×`"é"` (32 bytes, 16 units) | throw (fail-closed is fine) | throw |
| minter, `NODE_ENV=production` | exit 1 | exit 1 |
| minter, `NODE_ENV=Production` | exit 1 | **exit 0, token minted** → N3 |
| minter, `--merchant "   "` / no args / `--ttl` 0, -5, `abc`, 1.5 | exit 1, no token | exit 1, no token (all) |
| minter, `--merchant "  m-1  " --subscriber "  s-1  "` | trimmed claims | `{"merchantId":"m-1","subscriberId":"s-1"}` |
| minter, `--merchant --subscriber s-1` | usage error | mints `merchantId:"--subscriber"` → N4 |
| minter, `--merchant "'; DROP TABLE orders;--"` | claims only, no sink | signed as a claim, no SQL path |
| token signed with the committed placeholder, against the running api | recorded risk for task 8 | verifies (200), route still unauthenticated until task 7 |

## Prior findings

- **F1 (alg pin untested) — CLOSED.** `tests/auth.test.ts:111-118` adds HS512 with the correct
  secret. The mutation run shows the test fails when the pin is removed. The property is now
  guarded by a test, not only by an option value.
- **F2 (whitespace-only `merchantId`) — CLOSED for Unicode White_Space.** Trim runs before the
  length check in the verifier (`src/middleware/auth.ts:44-48`) and in the minter
  (`src/scripts/mint-token.ts:19,26`). Ten probes pass. The residual is N1.
- **F3 (`iss`/`aud`, maximum lifetime) — OPEN, deferred in writing.** `tasks.md` records the
  deferral and the trigger: decide before Part 2. Probes still return 200 for a 10000-day and for
  a `1e308` `exp`. This is not a regression and not silent.
- **F4 (published dev secret) — PARTIAL, as planned.** The minter now refuses
  `NODE_ENV=production`, and both placeholders clear the new length floor (37 and 36 chars), so the
  hardening did not leave a stack that cannot boot. The README warning is carried in task 8
  acceptance. The exposure itself is unchanged by design: the committed placeholder still signs
  tokens that the running api accepts, and the api binds loopback only.

## New optional findings

### N1 — `trim()` does not remove zero-width or format characters (`src/middleware/auth.ts:44-54`)

`String.prototype.trim` removes Unicode White_Space only. U+200B (zero-width space) is category
Cf, not White_Space, so it survives. Probe: `{"merchantId":"\u200b"}` → 200 with
`req.auth.merchantId = "\u200b"`. U+0000 also survives (`"\u0000"`, `"m\u0000-1"` → 200).

Impact is the F2 impact, unchanged in kind and smaller in reach: the scope matches no row, so the
route returns an empty list instead of 401. No cross-tenant read, no auth bypass. A NUL id fails
later at the database boundary, which fails closed.

Fix if wanted, one line: reject an id whose trimmed form is empty under a stricter class, for
example `!/[^\p{Cf}\s]/.test(merchantId)`, or require an id shape such as `^[A-Za-z0-9_-]{1,64}$`.
The second option also bounds the claim length. Both are task 6/7 territory as much as auth.

### N2 — The secret guard is a length floor, not a strength floor (`src/middleware/auth.ts:21`)

`secret.length < 32` accepts 32 spaces, 32×`"a"` and any other low-entropy 32-character value. The
guard also never overstates strength in bytes, so it is safe in the direction that matters. The
comment says "at least 256 bits", which is about key size, not entropy.

Impact: an operator who sets a weak 32-character secret gets no warning. Mitigation already
recorded: task 8 README carry states the placeholder must be replaced in any real deployment.
Cheap optional: reject a secret that repeats one character, or log one warning when
`NODE_ENV !== "production"` and the placeholder literal is in use.

### N3 — The production refusal is an exact string match (`src/scripts/mint-token.ts:11`)

`NODE_ENV=Production` (capital P) mints a token. Express treats only lowercase `production` as
production, so the comparison matches ecosystem convention and is defensible. Record it as a known
limit; no action required.

### N4 — A flag value can swallow the next flag (`src/scripts/mint-token.ts:5-8`)

`--merchant --subscriber s-1` yields `merchantId: "--subscriber"` and a valid token. Impact is a
dev footgun only: the token is scoped to a bogus id and matches no row. A `startsWith("--")` check
in `flag()` would close it.

## Notes

- `tests/auth.test.ts:111` cites "review F2" for the alg pin. In the security report F2 was the
  trimming finding; the pin was F1. The citation points at a different persona's numbering. Fix
  only if the labels matter for the external reviewer.
- A local `.env` copied before this fix holds the old 18-character secret, so `npm run dev` now
  fails at import with a clear message. That is fail-fast and correct, but the task 8 run section
  should say "re-copy `.env.example` after this change" next to the `cp` command.
- No repository file was modified by this audit. `git status --short` shows only an untracked
  review report written by another persona.

## Verdict

**DEGRADE** — all twelve required checks are `evaluated` and green; the only `notApplicable` row is
the file/network surface, which the changed code does not touch. The claim holds under 60 probes:
whitespace-only scope ids are rejected, the scheme is case-insensitive without prefix confusion,
the 32-character secret floor is enforced on both sides, the minter refuses production, and the
HS512, trim and case tests are mutation-proven. Prior F1 is closed, F2 is closed for Unicode
White_Space, F3 is deferred in writing with a decision trigger, and F4 is partially addressed with
its README carry recorded.

The verdict is DEGRADE, not PASS, because four optional findings are open (N1 zero-width scope id,
N2 length-only secret rule, N3 exact-match production check, N4 flag swallow). None is a blocker
and none needs to land before task 6.

Decision-log rows checked: D001, D002, D003, D004, D005, D007, D011, D014.
Load-bearing for this recheck: D001 (single HS256 token class, `merchantId` from claims only),
D004 (validate both boundaries, fail closed), D007 (generic error bodies, details server-side).