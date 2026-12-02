# Task 5 — code review: subscriber-scoped JWT auth middleware (D001, risk high)

reviewed: `73c3aea` (range `8a93526..73c3aea`) | reviewedBy: code-reviewer |
decisionLog: D001–D014 read; load-bearing D001, D004, D005, D012, D014 | window: 2026-12-02 10:48Z–10:52Z |
recheckCondition: diff changed, gates re-run, spec amended, or task 7 mounts the middleware.

## Method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md`
(tasks 1–8, Fix C4, Fix T1, task 5 carries O1/O2/O4), `changes/part-1-orders-fix/specs/tenant-auth/spec.md`,
`changes/part-1-orders-fix/specs/orders-api/spec.md`, `CONTEXT.md`, `docs/decision-log.md`, `src/app.ts`,
`tests/setup.ts`, `vitest.config.mts`, `.env.example`, `docker-compose.yml`, and the full commit diff.

Executed evidence (review only, no file edits):

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0; 1 info on `src/routes/orders.ts` (accepted snapshot) |
| `npm run build` then `npm test` (that order) | exit 0; 3 files, 16 tests passed |
| `npm test -- auth` | exit 0; 11 tests passed |
| `npm run token -- --merchant m-1 --subscriber s-1` + `jose` decode | header `{"alg":"HS256"}`, payload `{"merchantId":"m-1","subscriberId":"s-1","iat":…,"exp":…}` (exp = iat + 3600) |
| `jose` verify of a token without `exp` | verifies, payload `{"merchantId":"m-1"}` — the `exp` guard is load-bearing, its test is non-vacuous |
| grep `as any` / `as unknown` / `<any>` / `: any` in new code | none |
| grep `requireAuth` / `getAuth` in `src` | no mount point (expected, task 7) |
| grep `TODO` / `FIXME` / `XXX` / `debugger` | none |

Not touched: shared compose stack, git state, other reviewers' untracked report.

## Checks

| Check | Subject | Criterion | Requirement | State |
|---|---|---|---|---|
| C1 | Diff scope | touches nothing outside the spec tasks and Discovered Tasks | required | evaluated — pass: 6 files; `tests/app.test.ts` and `package.json` are the explicit task-5 carries O1/O2/O4; `Discovered Tasks` empty and unused |
| C2 | Acceptance evidence in code | every acceptance criterion of the task has evidence (file/path) | required | evaluated — pass: valid token → `src/middleware/auth.ts:49` plus `tests/auth.test.ts:36`; subscriberId passthrough → `src/middleware/auth.ts:50-52` (`tests/auth.test.ts:45`); missing header → `src/middleware/auth.ts:30-31` (`tests/auth.test.ts:54`); bad signature → `src/middleware/auth.ts:54-56` (`tests/auth.test.ts:75`); expired → same catch (`tests/auth.test.ts:83`); missing merchantId → `src/middleware/auth.ts:42-46` (`tests/auth.test.ts:91`); no `exp` → `src/middleware/auth.ts:44` (`tests/auth.test.ts:107`); unset `DATABASE_URL` branch → `src/db.ts` guard, `tests/bootstrap.test.ts:13` |
| C3 | Trust-boundary typing | no type escapes (`any`, casts) at trust boundaries | required | evaluated — pass: `payload` destructured as `unknown` and narrowed by `typeof` at `src/middleware/auth.ts:37-44`; no cast in `src` or tests; `req.auth` typed optional, `getAuth` closes the gap |
| C4 | New failure paths | handled, or rethrown with a comment | required | evaluated — pass: module guard `src/middleware/auth.ts:18-22`; five 401 paths; catch carries its comment at `:55`; `getAuth` throws on unmounted route `:63` |
| C5 | Committed junk | no TODO/FIXME/debug or log breakage | required | evaluated — pass: `console.log(token)` in `src/scripts/mint-token.ts:35` is the tool's stdout, `console.error` at `:13`/`:22` is usage/diagnostics; no leftover markers; no `dist` in the commit |
| C6 | Duplication and size | no copy-paste > 30 lines, no new function > 200 lines without a reason | optional | evaluated — pass: tests share one `mint` helper; largest new function is `requireAuth` (35 lines); the duplicated secret resolution is 2 lines (see O1) |
| C7 | Naming | naming does not lie | optional | evaluated — pass: `requireAuth`, `getAuth`, `AuthContext`, `mint-token` match behaviour; `getAuth` throws when auth is absent, so the name does not overstate safety |
| C8 | Decision-log consistency | nothing in the diff contradicts an active row | required | evaluated — pass: D001 (HS256, merchantId claim, optional subscriberId `src/middleware/auth.ts:36-52`), D004 (generic 401, fail closed `:31`, `:46`, `:56`), D005 (`jose` only), D012 (`src/middleware/`), D014 (placeholder secret `docker-compose.yml:27`, no real secret committed) |
| O1 | Env guard strength | optional finding | optional | evaluated — DEGRADE (record only) |
| O2 | Claim-branch test coverage | optional finding | optional | evaluated — DEGRADE (record only) |

## Findings

### O1 — The env guard checks presence, not strength (`src/middleware/auth.ts:18-22`)

The guard rejects an unset `JWT_SECRET`. It accepts any non-empty string as an HS256 key.
`docker-compose.yml:27` supplies `change-me-dev-only`, 17 characters. An offline search for a
short HS256 key is cheap, so a leaked token from that stack is forgeable.

The task claims a module-load env guard, not key strength. Treat both notes as record only:

- Dev path is acceptable: the value is a placeholder and no real secret is committed.
- Production step: require at least 32 bytes and reject the example value.
- One resolver serves both call sites. The same two-line block is repeated at
  `src/scripts/mint-token.ts:11-12`.

### O2 — Two claim branches have code but no test (`src/middleware/auth.ts:30`, `:43`)

- `merchantId.length === 0` rejects an empty claim. No test signs an empty claim. `tests/auth.test.ts:99` covers a non-string claim only.
- The header test `startsWith("Bearer ")` is case-sensitive. RFC 7235 makes the scheme case-insensitive, so `bearer <token>` returns 401. `tests/auth.test.ts:60` covers `Basic` only.

Record only. Real clients send `Bearer`.

## Deferred, not a finding

- `tenant-auth` requirement "trusted scope only" (client-supplied merchant id ignored) has no task-5 evidence. `tasks.md` task 7 owns that isolation test. The plan is followed.
- The middleware has no mount point in `src`. Grep confirms no half-wired route, so this diff adds no unauthenticated path. Task 7 mounts it.
- Biome info on `src/routes/orders.ts` is the accepted buggy snapshot, fixed in task 7.

## Verdict

**DEGRADE** — all required rows (C1–C5, C8) pass with code evidence and green gates. Two optional
findings, O1 and O2, are record only. No blocker.

Decision-log rows checked: D001, D002, D003, D004, D005, D006, D007, D008, D009, D010, D011, D012,
D013, D014.