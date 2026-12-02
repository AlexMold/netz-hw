# Parts 3–5 — pipeline debug write-up, VERIFICATION / SECURITY / PERF

## Goal

Ship the remaining assessment deliverables:

- **Part 3**: the pipeline-debug write-up — two root causes, which error
  block is a consequence, why the wrong fix order fails, and the corrected
  workflow section.
- **Part 4**: `VERIFICATION.md` (the required Vitest and Playwright tests
  already exist and are green).
- **Part 5**: `SECURITY.md` and `PERF.md`, with one **implemented** caching
  decision behind the PERF claim.
- **Optional (+20)**: answers to Q3 (indexing), Q5 (auth & tenancy),
  Q6 (idempotency), grounded in the shipped code.

## Context

Parts 1, 2 and 6 are converged. Already in the tree and green: 162 API
tests + 20 web tests (including `tests/eligibility.test.ts` and
`tests/accept-offer.test.ts`), one Playwright E2E covering
start → accept discount → confirm with persisted-state assertions,
`docs/cwv-measurement.md` (Lighthouse evidence, gzip before/after),
`BUGS.md`, ADRs 0001–0005, and the index
`orders_merchant_status_idx ON orders (merchant_id, status)`.

**Part 3 is an analysis task, not an implementation task** (user
correction): the brief asks to identify the root causes, explain the
dependency and the wrong-order failure, and *write the corrected workflow
section*. No CI workflow is added to this repository.

The only runtime change in this change is the nginx cache policy (D039).
Everything else is documentation whose claims must trace to code, tests
or recorded measurements.

## Approach

- `docs/pipeline-debug.md` — the three given error blocks, the two root
  causes (database credential rejection; the `string | undefined` type
  error), the consequence chain (failed migrate → absent relation →
  integration failure), why fixing the consequence first masks the cause,
  the correct order, and a corrected workflow section as a YAML fragment.
  The reasoning is verified by reproducing the chain against a throwaway
  Postgres (no repository artifact), not only asserted.
- `web/nginx.conf` — explicit SPA cache policy: content-hashed assets
  immutable for one year, HTML `no-cache`, dev-token `no-store` unchanged.
  Verified by response headers, pinned by an E2E assertion, and measured
  (transfer/LCP before/after appended to `docs/cwv-measurement.md`).
- `SECURITY.md` — how the Part 1 bug class is prevented across the app:
  parameterised SQL, structural tenant scoping, boundary validation, the
  authz model, secrets handling, OWASP Top 10 mapping, and the honest
  residual list (no OS image CVE scan, tag-pinned node bases,
  merchant-wide idempotency namespace, no rate limiting, no RLS).
- `PERF.md` — the CWV reading (citing the measurement doc, not restating
  unverified numbers), bundle discipline, and the caching decision with
  its measured evidence and its tradeoff.
- `VERIFICATION.md` — features the accept-offer idempotency path (D038):
  what the agent produced, what was rejected/rewritten (the pre-lock
  status decision and the mocked-23505 race test), and how correctness was
  proven before committing (guard tests, live concurrent probes, review
  rechecks). Also cross-checks that the brief's required tests exist.
- `docs/technical-questions.md` — Q3/Q5/Q6 answered against this tree;
  Q3 includes a real `EXPLAIN` run showing the planner's choice.
- README: links + Status; final claim check; converge.

Rejected alternatives:

- **A real `.github/workflows/ci.yml` verified by a GitHub Actions run** —
  the brief asks for a write-up, not an implementation (user correction).
  Cost recorded: the corrected fragment is not executed on GitHub; the
  dependency chain is verified locally on a scratch database instead.
- **Featuring the frontend optimistic accept in VERIFICATION.md** — user
  chose the idempotency path: two review-found race windows, a rejected
  design, live probes and guard tests give a stronger evidence chain.
- **Documenting the current implicit caching only** — user chose to
  implement the policy so the PERF decision is measured rather than
  aspirational.

## Decisions (logged)

- **D037**: Part 3 is analysis-only; no CI workflow ships in this repo.
- **D038**: VERIFICATION.md features the accept-offer idempotency path.
- **D039**: explicit nginx SPA cache policy, implemented and verified.
- **D040**: optional Q3/Q5/Q6 answered in `docs/technical-questions.md`.

## Notes

- English only. No brief text, private paths, usernames or harness
  metadata. VERIFICATION.md describes the agent workflow generically
  (coding agent, fresh-context reviewers) without naming tools outside
  this repo's dependency list, and without any reference to recordings.
- Every number in the new docs traces to a recorded measurement or a
  command run in this change; targets and concepts are labeled as such.
- Discovered gaps (e.g. a missing test the brief requires) go to
  `## Discovered Tasks` and need explicit approval — no silent new work.

## Annotations

Self-check A1–A6 (agent, 2026-12-02):

- A1: every task has an objectively checkable done-state (sections
  present, headers asserted, EXPLAIN output recorded, links resolve).
- A2: dependency order 1 → 2 → 3/4 → 5 → 6 → 7; PERF (4) depends on the
  cache implementation (2); checkpoints after 1–4 and after 5–6.
- A3: testing strategy is explicit — docs verified by claim tracing and
  command execution; the one runtime change verified by an E2E header
  assertion plus the existing green gates and a before/after measurement.
- A4: acceptance criteria are behavioral (a header value, a planner choice,
  a reproduced failure chain), not "good documentation".
- A5: no conflict with an active row — D036 keeps the CWV protocol
  limitation accepted (PERF cites it, does not re-litigate it); D032's
  shared dev row is unchanged; D037–D040 record the user's direction.
- A6: every task traces to a requirement in the deltas (assessment-docs
  NEW, cancellation-ui ADDED cache policy). No runtime behavior changes
  beyond the cache headers.
