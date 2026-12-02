# Part 3 — pipeline debug

The given run failed with three blocks:

```
npm run db:migrate        → password authentication failed for user "ci"
npm run test:integration  → relation "cancellation_offers" does not exist
npm run typecheck         → cancellation.ts(42,18) TS2345:
                            'string | undefined' not assignable to 'string'
```

## Two root causes, one consequence

| Block | Role | Cause |
|---|---|---|
| migrate: auth failed | **root cause 1** | the credential the workflow presents is not the credential the Postgres service was started with (mismatched or unset `DATABASE_URL` password) |
| integration: relation missing | **consequence of 1** | migrate never applied the schema, so the table the test reads does not exist |
| typecheck: TS2345 | **root cause 2** | an optional value reaches a `string` parameter. Code-level, independent of the database |

## Why the wrong order fails

- **Fixing the consequence first** (create the table by hand, let the test
  own schema, skip or retry it) produces a passing test while migrate still
  fails. The schema now drifts from the migrations and the next clean run
  breaks again — cause 1 is hidden, not fixed.
- **Fixing the type error first** leaves the job red at migrate. Worse, if
  typecheck runs first and aborts the job, the database step never runs, so
  cause 1 cannot even be observed.
- **Correct order**: fix the credential → migrate applies the schema → the
  relation exists → block 2 disappears **with no test change** (that is the
  proof it was a consequence) → fix the type error → green.

For TS2345, narrow at the boundary (validate or guard so the value is a
`string` before the call). `!` or `as string` silences the compiler and
moves the failure to runtime. This repo does it with zod schemas and a
`requireSubscriber` guard, so the claim is a `string` by the time the
service sees it.

## Reproduced

Throwaway Postgres 16 container, role `ci`, no repository artifact:

```
A  DATABASE_URL=postgres://ci:wrong-password@…/zenith npm run db:migrate
   → password authentication failed for user "ci"
B  SELECT id FROM cancellation_offers LIMIT 1;
   → ERROR:  relation "cancellation_offers" does not exist
C  fix ONLY the credential, re-run db:migrate
   → applied 001_init.sql … 004_contract.sql
D  the same query, test untouched
   → offers: 0   (relation exists)
```

B appeared without touching any test; D vanished without touching any
test. The dependency is demonstrated, not asserted.

## Corrected workflow section

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: ci
          POSTGRES_PASSWORD: ${{ secrets.CI_DB_PASSWORD }}
          POSTGRES_DB: zenith
        ports: ["5432:5432"]
        options: >-
          --health-cmd pg_isready --health-interval 10s
          --health-timeout 5s --health-retries 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run typecheck          # root cause 2, independent
      - run: npm run db:migrate         # must precede schema-reading tests
        env:
          DATABASE_URL: postgres://ci:${{ secrets.CI_DB_PASSWORD }}@localhost:5432/zenith
      - run: npm run test:integration
        env:
          DATABASE_URL: postgres://ci:${{ secrets.CI_DB_PASSWORD }}@localhost:5432/zenith
```

Three properties do the work: **one credential source** (the same secret
feeds the service and the connection string — a literal duplicated in two
places is how they drift), **migrate before the tests that read the
schema**, and **no `continue-on-error`** on migrate, so a failure stops the
job instead of surfacing later as a missing relation.

## Mapping to this repo

`cancellation_offers` is a real table here (`002_expand.sql`).
`db:migrate` and `typecheck` exist as written; `test:integration`
corresponds to `npm test` (Vitest + supertest) and `npm run test:e2e`
(Playwright). No CI workflow is shipped in this repository — the brief
asks for the write-up and the corrected section (D037).
