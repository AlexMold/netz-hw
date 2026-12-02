# Task 4 — adversarial review: one-command isolated startup (D014)

reviewed: `a84a8a1` (range `06c7fac..a84a8a1`) | reviewedBy: adversarial (1 fresh context) |
decisionLog: D001–D014 checked, load-bearing D002, D005, D006, D012, D014 | window: 2026-12-02
10:36Z–10:43Z | recheckCondition: diff changed / gates re-run / spec amended.

## Scope and method

Read first: `changes/part-1-orders-fix/proposal.md`, `changes/part-1-orders-fix/tasks.md` (task 4,
Fix C4, Fix T1, task 5, task 7 carry lines), both delta specs (`specs/orders-api/spec.md`,
`specs/tenant-auth/spec.md`), `CONTEXT.md`, `docs/decision-log.md` (D001–D014). No living `specs/`
exists yet, so the acceptance baseline is task 4's own `Acceptance`/`Verify` clauses plus D014.

Bias applied: disprove. Eight attacks: (1) does the image really contain only production
dependencies and no process docs, secrets or tests; (2) does the build-stage output layout actually
sit where `CMD` points; (3) is the port binding loopback-only or only written that way; (4) does the
200 on `/v1/orders?status=paid` prove the api can reach the db at all; (5) does `db/init.sql` still
seed a *fresh* volume, or only the long-lived one; (6) can the build be reproduced from the tracked
tree alone with no host node/npm and no untracked inputs; (7) is the `package.json` reformat a
content change in disguise; (8) do the committed process documents stay English, path-free, and
consistent with the tree.

Executed: `npm run typecheck`, `npm run lint`, `npm run build` then `npm test` (that order),
`docker compose ps`, `docker compose config`, `docker compose build --no-cache` (cache-free rebuild
of the same tree), live `curl` on the running api, `lsof -nP -iTCP:3000`/`:5432`,
`docker run --rm --entrypoint sh <image>` inspection of `/app`, `/app/dist`, `/app/node_modules`,
`npm ls --omit=dev` inside the image, `docker inspect` of the image and of the running container
(env, user, ports, restart policy, readonly rootfs), `docker history`, `psql` against the running db,
an in-container `pg` query using the container's own `DATABASE_URL`, and a throwaway `postgres:16-alpine`
container that applied `db/init.sql` to an empty data dir (removed afterwards). A semantic
`package.json` diff between `06c7fac` and `a84a8a1`. Grep of the whole commit for local paths and
usernames.

Limits. A literal clean-clone run was **not** executed: it would require tearing down the shared
compose stack. Equivalence was established instead by (a) every build input is `git ls-files`-tracked
(`Dockerfile`, `.dockerignore`, `package.json`, `package-lock.json`, `tsconfig.json`, `src/**`),
(b) every local-only artifact (`node_modules/`, `dist/`, `.env`) is both gitignored and
`.dockerignore`d, (c) `docker compose build --no-cache` succeeded on that tree producing the same
image content, and (d) the api service takes `DATABASE_URL`/`JWT_SECRET`/`PORT` from `docker-compose.yml`
literals, never from a `.env` file. Also note: `200 {"orders":{}}` does **not** by itself prove db
reachability, because the snapshot handler serializes the un-awaited Promise; connectivity was proven
separately from inside the api container (`select count(*) from orders` → 3).

Runtime state left as found: db and api still up and healthy, api still answers 200. The cache-free
rebuild replaced the `zenith-assessment-api` local tag with byte-equivalent content; the running
container was not recreated or stopped. No files outside this report were written.

## Findings (all record-only — no required row failed)

**F1 — the runtime image runs as root (optional, security hardening).** The runtime stage has no
`USER` directive: `id` inside the container is `uid=0(root)`, `HostConfig.ReadonlyRootfs=false`, and
build-time `npm ci` installed 159 packages as root. Nothing in the assessment breaks from this, but an
external reviewer will notice, and the base image already ships an unprivileged `node` user
(uid 1000) — `USER node` plus `--chown=node:node` on the two `COPY` lines is a two-line fix. Reopen
condition: a review that grades image hardening, or Part 2 adding a published web container.
`shortcut`-style limit: acceptable while the only surface is a loopback port with dev placeholders.

**F2 — the api service has no healthcheck and `restart: no` (optional, operability).** D014 names
"healthchecks"; only `db` has one. `docker compose up --build` therefore returns when the api
container is *created*, not when it answers, so a reviewer's immediate `curl` races the Express
startup, and `docker compose up -d --wait` waits for the db only. A crashed api (e.g. the snapshot
route's unhandled rejection on a db outage) stays down until the stack is brought up again. Reopen
condition: Part 2 adds the web service, which will want `condition: service_healthy` on api.

**F3 — `AGENTS.md` and `CONTEXT.md` still enter the build context (optional, hygiene).**
`.dockerignore` excludes `changes`, `docs`, `tests`, `db`, `.git`, `.env*`, `*.local.md` (so
`CONTEXT.local.md` is covered) but not `AGENTS.md` / `CONTEXT.md`. They never reach the image — the
runtime `/app` holds exactly `package.json`, `package-lock.json`, `dist/`, `node_modules/`, and only
`package*.json`, `tsconfig.json` and `src/` are `COPY`ed — so the commit message's claim ("keeps
secrets/process docs out of the image") holds. The stronger claim "out of the build" does not; one
line in `.dockerignore` closes it.

**F4 — task 3 and the two fix tasks are closed in this commit, not where the work landed (optional,
process).** At `06c7fac` the `Fix C4 (cycle 1)` and `Fix T1 (cycle 2)` checkboxes were still open;
this commit ticks them, closes task 3, routes O1/O2/O4 to task 5 and O3 to task 7, and commits the
cycle-2 report. The code they describe is genuinely in `16f8e94`/`06c7fac` and was reviewed there, so
this is bookkeeping, not a scope grab — but D002 places a human checkpoint *between* tasks and nothing
in the repo records that the human approved task 3. As committed, the closure reads as self-approved.
Reopen condition: the human ack arrives after this commit (record it in `tasks.md` then).

**F5 — floating base image tag (optional, supply chain).** `node:22-alpine` resolves to a moving
minor (`22.23.5` today). "Clean checkout → same image" is therefore true today and not guaranteed
later. `22.23.5-alpine` or a digest pin would make it literal. Recorded only; the task and D014 both
name `node:22-alpine`.

Note (not a finding): `npm ci --omit=dev` leaves empty 4 KB scope directories (`@biomejs`, `@vitest`,
`@types`, `@esbuild`, `@rolldown`, `@oxc-project`, `@paralleldrive`) with no package content;
`npm ls --omit=dev` inside the image lists exactly the four runtime dependencies.

## Rubric 1 — code-reviewer

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| C1 | diff surface | touches only the declared file set + process docs | required | evaluated | pass — `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `package.json` (format), `src/db.ts` (comment) are exactly the declared `Files:`; `tasks.md` and `reviews/task-3-fix-t1-cycle2.md` are process documents; no `src/` logic and no test file touched. Bookkeeping timing: F4 |
| C2 | acceptance criteria | every criterion has evidence in code | required | evaluated | pass — one-command start: `Dockerfile` (`npm ci`, `npm run build`, `CMD ["node","dist/src/server.js"]`) + `docker-compose.yml` `api` block; 200 with the buggy payload verified live; seed 3 rows `m-1`/`m-2` via `psql`; four gates exit 0 |
| C3 | type escapes | no `any`/cast at a trust boundary | required | evaluated | pass — the diff adds no TypeScript; the `src/db.ts` change is comment-only |
| C4 | new failure paths | handled or explicitly rethrown | required | evaluated | pass — no new runtime code path; the container-level failure surface it *creates* is recorded as F2 (no api healthcheck, no restart policy) |
| C5 | committed junk | no TODO/FIXME/debug | required | evaluated | pass — grep over `Dockerfile`, `.dockerignore`, `docker-compose.yml`: no markers, no `console.*`, no `debugger` |
| C6 | size / duplication | no copy-paste > 30 lines, no > 200-line function | optional | evaluated | pass — 18-line Dockerfile, 11-line `.dockerignore`, 13-line `api` block; nothing duplicated |
| C7 | naming | names do not lie | optional | evaluated | pass — "production deps only, compiled output, no source/tests" matches the image (81 prod packages, 4 JS files, no `.ts`, no tests); `change-me-dev-only` is honest about itself |
| C8 | active decisions | nothing contradicts D001–D014 | required | evaluated | pass — D014 realized (one command, multi-stage, db+api); D006 `db/init.sql` mount unchanged and read-only; D005 untouched (no new library, lock file unchanged); D012 untouched; the missing api healthcheck is a gap inside D014's wording, not a contradiction (F2) |

## Rubric 2 — security-auditor

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| S1 | secrets | no keys/tokens/secrets in the diff | required | evaluated | pass — only the `change-me-dev-only` placeholder, identical to `.env.example` and to the host `.env` placeholder; no key material; no npm token in the image (`/root/.npmrc` absent); `git ls-files` shows `.env.example` only |
| S2 | sinks | parameterized or allowlisted | required | notApplicable | the diff adds no SQL, shell interpolation or URL construction; `CMD` is exec form. The snapshot route's concatenated query is task-7 scope and is not re-litigated here |
| S3 | authorization | new data path guarded; no trusted client IDs | required | notApplicable | no endpoint, query or data path added by this diff; auth is task 5 |
| S4 | PII / credentials in logs | none | required | evaluated | pass — no logging added; container logs carry no request data; the db password appears only as the compose dev placeholder already present at task 3 |
| S5 | new dependencies | pinned + CVE checked | required | evaluated | pass — `package.json` is semantically identical to `06c7fac` (sorted-JSON diff empty), `package-lock.json` unchanged, no package added; cache-free rebuild installed 81 prod packages from the lock. Base-image tag pinning recorded as F5 |
| S6 | file / network surfaces | validated | required | evaluated | pass — published port is loopback-only (`lsof`: `127.0.0.1:3000` LISTEN; the host LAN address refuses, `:5432` likewise); the `db/init.sql` bind mount is repo-relative and `:ro`; the build context is narrowed by `.dockerignore`; image inventory shows no `.env`, no `changes/`, no `docs/`, no tests. Root user recorded as F1 |

## Rubric 3 — test-engineer

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| T1 | gates | full run green | required | evaluated | pass — `typecheck` 0, `lint` 0 (one pre-existing `info` in the untouched snapshot route), `test` 2/2 passed, `build` 0; `build` then `test` in that order also green |
| T2 | coverage of new behavior | test from the spec's Testing Strategy | required | evaluated | pass — `tasks.md` Testing Strategy declares tasks 1–4 verified by git evidence / gates / docker+curl smoke rather than unit tests; the smoke was executed (200 + payload, in-container db query, `psql` seed, cache-free rebuild) |
| T3 | assertion quality | asserts the criterion, not internals | required | notApplicable | the diff adds no test; the smoke evidence asserts observable outputs only (status code, body shape, row count, package list) |
| T4 | spec edge cases | empty/boundary/failure path tested | required | evaluated | pass — the only reachable edge here is first-boot seeding: `db/init.sql` applied to an empty `postgres:16-alpine` data dir produced exactly the 3 documented rows; non-loopback reachability and fresh-image dependency set (`npm ls --omit=dev`) also asserted |
| T5 | existing tests | not tweaked to pass | required | evaluated | pass — no test file appears in the diff (`git show --stat`) |
| T6 | fixture determinism | no order/network/clock dependence | optional | notApplicable | no fixture added; the seed rows are keyed by `ON CONFLICT (id) DO NOTHING`, so re-application is order-independent |

## Rubric 4 — web-performance-auditor

| ID | subject | criterion | requirement | state | result |
|----|---------|-----------|-------------|-------|--------|
| W1 | applicability | is this a UI change | required | evaluated | pass (not applicable to UI) — backend and container tooling only; the repo has no client code yet (web joins in Part 2) |
| W2 | measurand | LCP/INP/CLS for the changed route | required if applicable | notApplicable | no UI route exists |
| W3 | numbers with baseline | same tool, same point | required if applicable | notApplicable | no measurement taken or claimed |
| W4 | critical path | no unbounded dependencies | required if applicable | notApplicable | no frontend bundle or render path |
| W5 | forced reflow | none in touched UI | optional | notApplicable | no UI touched |
| W6 | a11y | no regression | required if applicable | notApplicable | no UI touched |

## Verdict

**DEGRADE** — all required rows green (C1–C5, C8, S1, S4, S5, S6, T1, T2, T4, T5, W1); five
record-only findings (F1 root user, F2 api healthcheck/restart, F3 build context, F4 closure timing,
F5 base-image pinning). None of them changes the observable acceptance behaviour, so task 4 can close
with the findings carried forward — F1/F2 to the Part 2 web-service task, F3/F5 as one-liners
whenever the Dockerfile is next touched, F4 at the human checkpoint.