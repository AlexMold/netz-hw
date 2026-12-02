# BUGS.md — defects in the provided orders handler

The original module is preserved verbatim as the repository's first commit;
the fix landed incrementally on top (auth → repository → route). Every defect
below follows the same structure: what it was, what it caused, the fix, and
the test that pins it. Defect classes 4–6 extend the original three: the
handler's problems are not limited to the obvious ones.

## 1. SQL injection via string concatenation

- **What it was:** `status` was concatenated directly into the SQL text
  (`"... WHERE status = '" + status + "'"`).
- **What it caused:** any caller could rewrite the query — read or destroy
  arbitrary data (`' OR '1'='1`, stacked statements, `pg_sleep` probes).
- **The fix:** two layers. The route rejects anything outside the status
  allowlist with 400 before any query runs (`src/validation.ts`); the
  repository binds both values as parameters (`$1`, `$2`) and never builds
  SQL from input (`src/repositories/orders.ts`).
- **Pinned by:** `tests/orders-route.test.ts` (injection → 400, no query),
  `tests/orders-repo.test.ts` (payload bound as a value, SQL text static).
  Verified against real Postgres with `log_statement=all`: hostile statuses
  produce no statement at all.

## 2. Missing `await` on the query

- **What it was:** `const rows = pool.query(...)` without `await`.
- **What it caused:** `res.json({ orders: rows })` serialized a Promise —
  clients received `{"orders":{}}` instead of rows, with HTTP 200. Silent
  wrong behavior, not an error.
- **The fix:** `await` inside the route's try/catch; the response is built
  from resolved, validated rows only.
- **Pinned by:** `tests/orders-route.test.ts` (200 with actual row data).
  The original behavior is reproducible at the first commit.

## 3. Missing tenant filter (silent data isolation bug)

- **What it was:** the query had no `merchant_id` predicate, although the
  auth context carries `merchantId`.
- **What it caused:** every caller received every merchant's orders — a
  cross-tenant data leak with no error signal.
- **The fix:** structural, not per-route discipline. `requireAuth` derives
  the scope only from verified JWT claims; the repository requires
  `merchantId` by type AND a runtime guard (own-property, trimmed,
  non-empty) and always binds it (`WHERE merchant_id = $1`). No scope-less
  query path exists.
- **Pinned by:** `tests/auth.test.ts`, `tests/orders-repo.test.ts`
  (including a compile-time `@ts-expect-error` proof), and
  `tests/orders-route.test.ts` (client-supplied `merchantId` ignored).
  Live tenant matrix verified on seeded Postgres: m-1 sees only its rows,
  m-2 only its own.

## 4. Unvalidated query input (`as string` is an assumption, not a check)

- **What it was:** `req.query.status as string` — a cast, not validation.
  Express query values can be `undefined`, empty, an array (repeated key),
  or an object (extended parser).
- **What it caused:** garbage flowed into the SQL string (compounding
  defect 1); repeated keys produced `status=a,b` coercion surprises.
- **The fix:** zod schema at the request boundary — a single string from
  the allowlist `pending | paid | refunded | cancelled` (documented
  assumption). Missing, empty, repeated, unknown, or hostile values → 400,
  no query runs.
- **Pinned by:** five 400-variant tests, each asserting no repository call.

## 5. Unhandled query rejection (no try/catch)

- **What it was:** the async handler had no error handling around the query.
- **What it caused:** a database failure became an unhandled promise
  rejection — under Node's default behavior the process dies. Demonstrated
  live during review: a malformed probe crashed the api process; the
  container restart policy brought it back.
- **The fix:** try/catch → generic 500 `{"error":"internal error"}`; the
  error message (never the whole driver object, whose detail/query fields
  can carry row values) is logged server-side only.
- **Pinned by:** `tests/orders-route.test.ts` (rejection → 500, no
  internals in the body, message-only log shape asserted).

## 6. Unvalidated database output

- **What it was:** rows were serialized to the client without any shape
  check — the database was trusted implicitly.
- **What it caused:** schema drift (e.g. a column becoming `numeric`) or
  corrupted rows would reach clients unchecked; combined with defect 2 the
  "response" was not even rows.
- **The fix:** zod row schema at the response boundary (`id` non-empty
  string, `total_cents` integer, `status` allowlist member). A malformed
  row fails closed: generic 500, validation issues logged as path+code
  only, never row values.
- **Pinned by:** four malformed-row tests (wrong type, float `total_cents`,
  unknown status, empty id). The first three assert the generic body and no
  data leakage; the empty-id test asserts the fail-closed 500.

## Verification summary

- `npm test` — 52 tests across auth, bootstrap guards, app error handling,
  pool idle-error handling, repository, and route.
- Gates: `npm run typecheck`, `npm run lint`, `npm run build`.
- Live checks against the containerized stack + seeded Postgres: tenant
  matrix, injection probes, forced 500s, log hygiene.
- Review-driven hardening of our own intermediate code (error-middleware
  stack leak, healthcheck regression, body-parser client-error mapping) is
  documented in `changes/archive/2026-12-02-part-1-orders-fix/reviews/` — those were defects
  in the fix, not in the original module, and are recorded there honestly.
