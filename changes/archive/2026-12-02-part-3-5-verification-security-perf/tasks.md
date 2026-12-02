# Tasks — part-3-5-verification-security-perf

One task at a time. A task is done when its gates are green and its box is
ticked with a dated note. Checkpoints need human approval. Discovered work
goes to `## Discovered Tasks` and needs explicit approval.

## Testing strategy

Documentation tasks are verified by **claim tracing** (every number,
command, endpoint and file reference checked against the tree or a
recorded measurement) plus **command execution** where the doc claims
something runs. The single runtime task (2) is verified by an **E2E
response-header assertion**, the existing green gates, and a before/after
measurement. No new unit tests are added unless a required-coverage gap is
found — that becomes a Discovered Task, not silent work.

---

### 1. Part 3 — pipeline debug write-up — risk: normal, size: S
- [x] Write `docs/pipeline-debug.md`:
  - the three given error blocks quoted as given (migrate credential
    rejection, integration missing relation, typecheck TS2345);
  - exactly two independent root causes: (a) the database credential the
    workflow presents is rejected by the service it starts, (b) the
    `string | undefined` → `string` type error at the route boundary;
  - the consequence chain: failed migrate → schema absent →
    `relation "cancellation_offers" does not exist`; the integration block
    is NOT an independent failure;
  - why the wrong order fails: repairing the consequence (hand-created
    relation, skipped/retried test, test-owned schema) masks the credential
    cause and drifts from the migrations; fixing the type error first
    still leaves the job red at migrate, and a job that aborts at
    typecheck never even reaches the database step;
  - the correct order and how each step is confirmed green before the
    next;
  - a **corrected workflow section** (YAML fragment): a Postgres service
    with matching credentials, the connection string derived from the same
    values (no duplicated secret), migrate before the tests that need the
    schema, typecheck as an independent step, no `continue-on-error`
    masking;
  - a short mapping note: how the fragment's step names correspond to this
    repo's actual scripts (`db:migrate`, `test`, `test:e2e`, `typecheck`)
    and that `cancellation_offers` is a real table here.
- Acceptance: two causes + one consequence named · wrong-order failure
  explained · fragment parses as YAML · no CI file added to the repo
- Verify: reproduce the chain on a throwaway Postgres (wrong credential →
  migrate fails → relation absent; correct credential → migrate creates
  the relation → the integration-style query succeeds), record the observed
  output in the doc; parse the fragment with a YAML parser; privacy scan
- Depends: — · Files: `docs/pipeline-debug.md`
Done 2026-12-02: chain reproduced on a throwaway Postgres 16 (wrong credential → auth failure; relation absent; credential-only fix → 4 migrations applied; the same query succeeds with no test change), container removed. Fragment parses as YAML; run order ci → typecheck → db:migrate → test:integration; one secret feeds both the service and DATABASE_URL. No CI file added (D037). Gates green.

### Checkpoint after task 1
- [x] gates green · the analysis reviewed by the human (root-cause split
  and fix order are the opinionated part)

### 2. Cache policy implemented + measured — risk: normal, size: S
- [x] `web/nginx.conf`: `location /assets/` →
  `Cache-Control: public, max-age=31536000, immutable`;
  `location = /index.html` → `Cache-Control: no-cache` (covers the SPA
  fallback); `/dev-token.json` stays `no-store`; gzip unchanged.
- [x] Pin the policy in `e2e/cancellation.spec.ts` (or a sibling spec):
  assert the document header and a hashed asset header from real responses.
- [x] Rebuild the web image, verify headers with `curl -sI` for `/`,
  `/index.html`, a hashed asset and `/dev-token.json`.
- [x] Append the before/after observation to `docs/cwv-measurement.md`
  (headers are the primary evidence; any LCP/transfer figure labeled with
  its method and the D036 limitation).
- Acceptance: headers exactly as specified on all four paths · E2E green
  including the new assertion · gates green · measurement recorded
- Verify: `curl -sI` output recorded · `npm run test:e2e` · `npm run gates`
- Depends: 1 (checkpoint) · Files: `web/nginx.conf`, `e2e/`, `docs/cwv-measurement.md`
Done 2026-12-02: headers verified by curl on `/`, `/index.html`, the SPA fallback, a hashed asset and `/dev-token.json`; gzip unchanged. E2E asserts the document, asset and dev-token headers from real responses — green. Gates green; demo row reset.

### 3. SECURITY.md — risk: normal, size: M
- [x] Write `SECURITY.md`: the Part 1 bug class and how each instance is
  now structurally impossible (parameterised SQL + allowlist validation;
  repository layer requiring merchantId by type; row-shape validation;
  fail-closed errors), the authz model (JWT iss/aud/lifetime/iat caps,
  merchant vs subscriber claims, 403/404 semantics), secrets handling
  (env-only, `.env` gitignored, dev-token volume, no secret in the bundle),
  OWASP Top 10 mapping to concrete files/tests, and the honest residual
  list with compensating controls and "would ship next".
- Acceptance: every prevention claim cites a file or test that exists ·
  OWASP items mapped, not listed abstractly · residuals disclosed
- Verify: claim tracing (grep each cited path/test) · privacy scan
- Depends: 2 · Files: `SECURITY.md`
Done 2026-12-02: bug-class table cites code + tests (all verified to exist, including the exact test names); no dynamic SQL in src/ (checked); authz contract, secrets, OWASP A01–A10 mapped to concrete posture, residuals disclosed. ".env never committed" verified against full history: only .env.example was ever added, values are dev placeholders. Dev compose credentials disclosed as loopback-bound dev-only.

### 4. PERF.md — risk: normal, size: S
- [x] Write `PERF.md`: the CWV reading for the cancellation page (citing
  `docs/cwv-measurement.md` with tool/version/method and the D036
  limitation carried forward), bundle discipline (what is in the bundle,
  what was kept out, gzip, no images/font downloads, content hashes), and
  the caching decision from task 2 with its justification and tradeoff
  (immutable assets vs revalidated HTML; why `no-store` on the dev token).
- Acceptance: every figure traceable to the measurement record · one
  caching decision with a why · limitation not dropped
- Verify: claim tracing · privacy scan
- Depends: 2 · Files: `PERF.md`
Done 2026-12-02: LCP table, tool/version/profile and transfer figures copied from docs/cwv-measurement.md (both Lighthouse and curl numbers); D036 limitation carried forward verbatim in substance; bundle discipline lists the four runtime deps; the caching decision states policy, why, evidence and tradeoff.

### Checkpoint after tasks 2–4
- [x] gates green · cache headers verified · SECURITY/PERF reviewed by the
  human

### 5. VERIFICATION.md — risk: normal, size: M
- [x] Write `VERIFICATION.md` featuring the accept-offer idempotency path
  (D038): what the agent produced (the first accept implementation and its
  tests), what was rejected/rewritten and why (the pre-lock status
  decision; the mocked unique-violation race test that never exercised the
  live interleaving; the replay sites not bound to the path attempt id),
  and how correctness was proven before committing (guard tests, live
  concurrent same-key probes with recorded counts, fresh-context review
  rechecks, gates).
- [x] Cross-check the brief's required coverage and name the files:
  eligibility unit tests, idempotency unit tests, the
  start → accept discount → confirm E2E. Record any gap under
  `## Discovered Tasks` instead of silently adding tests.
- Acceptance: produced/rejected/proven sections all concrete · every proof
  reference resolves to a passing test or a recorded probe · required
  coverage cross-checked · no harness metadata, no recording references
- Verify: run the named tests · privacy scan · human review
- Depends: 3, 4 · Files: `VERIFICATION.md`
Done 2026-12-02: three rewrites named with their commits (3414315, 3280875, 6d32e4d — all verified to exist), five guard-test names verified verbatim in tests/accept-offer.test.ts, probe results cited from the archived tasks file. Coverage cross-check: 8 eligibility + 21 idempotency + 12 service tests re-run green (41), E2E named. The 23505-branch live-probe limit is recorded, not hidden. No harness metadata, no recording references.

### 6. Optional Q3/Q5/Q6 — risk: normal, size: S
- [x] Write `docs/technical-questions.md`:
  - **Q3**: the shipped `orders_merchant_status_idx (merchant_id, status)`,
    why that column order (equality tenant predicate first, then the
    status filter; tenant selectivity and scope), and a real `EXPLAIN`
    (or `EXPLAIN ANALYZE`) run recorded from the live database showing the
    planner's access path, plus how to confirm it at scale;
  - **Q5**: session vs JWT for this app, where tenant scoping must live so
    it cannot be bypassed (repository layer, not route discipline), citing
    ADR 0001/0002 and the tests;
  - **Q6**: the key (client-generated `Idempotency-Key`, once per logical
    operation), its uniqueness scope `(merchant_id, idempotency_key)`, the
    `FOR UPDATE` serialization and the post-lock re-read, replay vs 409
    semantics, and what changes for duplicate webhooks.
- Acceptance: three answers, each grounded in shipped code · EXPLAIN output
  recorded · anything unshipped labeled "would ship next"
- Verify: run the EXPLAIN · claim tracing · privacy scan
- Depends: 5 · Files: `docs/technical-questions.md`
Done 2026-12-02: Q3 carries four real EXPLAIN ANALYZE plans at 200k rows (inserts + trial index inside a rolled-back transaction; demo data verified back to 3 orders). Finding: ORDER BY id LIMIT 100 makes the planner prefer orders_pkey for dense predicates, and a selective predicate with a bad estimate walked 200,002 rows in 15.3 ms; (merchant_id, status, id) removes both the sort and the filter. Q5/Q6 cite shipped code, tests and ADRs; unshipped items labeled.

### Checkpoint after tasks 5–6
- [x] gates green · VERIFICATION and the answers reviewed by the human

### 7. README integration + final claim check — risk: normal, size: S
- [x] Link the new documents from README (a Deliverables/Docs section),
  update the layout and Status (Parts 3–5 delivered, optional answered).
- [x] Re-check every claim, command, endpoint, figure and link in the new
  documents against the tree; run the full gates and the E2E once more.
- Acceptance: links resolve · Status matches · no untraced claim · gates
  green
- Verify: link/claim check · `npm run gates` · `npm run test:e2e`
- Depends: 6 · Files: `README.md`
Done 2026-12-02: README gains a Write-ups section (BUGS, pipeline-debug, VERIFICATION, SECURITY, PERF, technical-questions), the layout lists the new root docs, Status records Parts 3–5 converged and all six parts delivered. Every link verified to resolve; gates and E2E re-run green.

---

## Discovered Tasks

- [ ] **Index `(merchant_id, status, id)` as migration 005** (found in task 6,
  measured). The shipped `(merchant_id, status)` index does not serve the
  shipped `ORDER BY id LIMIT 100` query at scale: the planner prefers the
  primary key, and a selective predicate with a poor estimate degraded to a
  200k-row index walk (15.3 ms). Adding `id` third removes the sort and the
  filter in both measured cases. Would ship as `005_orders_index.sql`
  (drop + create CONCURRENTLY, or create-then-drop), with the EXPLAIN
  evidence recorded in docs/technical-questions.md and a repo test pinning
  the index definition. **Needs explicit approval** — schema change outside
  the approved docs+cache scope.
  **Disposition 2026-12-02 (D041): DECLINED by the user** — recorded as a
  measured finding with "would ship next", not shipped. Reopen condition in
  the decision log.

## Converge (2026-12-02)

All seven tasks [x]; all three checkpoints approved by the user. The
Discovered Task (index 005) was declined and recorded as D041. Gates re-run
green (162 api + 20 web tests, lint, typecheck, both builds) and the E2E
green including the new cache-header assertions; demo row reset. Deltas
merged: specs/assessment-docs/ created (5 requirements),
specs/cancellation-ui/ gains the static asset cache policy (5 requirements
total). README links verified (13, none missing). Archived to
changes/archive/2026-12-02-part-3-5-verification-security-perf/.
