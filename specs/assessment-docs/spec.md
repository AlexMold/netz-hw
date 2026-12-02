# assessment-docs — living spec

Verified deliverable contract for the Part 3–5 write-ups and the optional
technical answers. Merged from the part-3-5-verification-security-perf change
(archive: `changes/archive/2026-12-02-part-3-5-verification-security-perf/`).
Documentation requirements; the only runtime change in that change set was
the cancellation-ui cache policy.

behavior specs are untouched except the cancellation-ui cache delta.

## ADDED Requirements

## Requirement: pipeline debug write-up
The repository SHALL contain `docs/pipeline-debug.md` analyzing the given
failed GitHub Actions run. It SHALL identify exactly two independent root
causes, name which of the three error blocks is a consequence of another,
explain why fixing them in the wrong order fails, and include a corrected
workflow section. The analysis SHALL NOT add a CI workflow to this
repository (D037).

### Scenario: two causes and one consequence
- **WHEN** a reviewer reads the write-up
- **THEN** the credential rejection and the type error are named as the two independent root causes, and the missing-relation integration failure is identified as a consequence of the failed migration

### Scenario: wrong order explained
- **WHEN** a reviewer reads the fix-order section
- **THEN** it explains that repairing the consequence first (creating the relation by hand, skipping or retrying the test) leaves the credential failure in place and hides it, and that the type error is independent of the database chain

### Scenario: corrected section present
- **WHEN** a reviewer reads the workflow fragment
- **THEN** it is syntactically valid YAML, wires the database credentials to the service it starts, runs migrations before the tests that need the schema, and does not mask the type error

## Requirement: AI verification note
The repository SHALL contain `VERIFICATION.md` naming the part built most
with a coding agent, stating what the agent produced, what was rejected or
rewritten and why, and how correctness was proven before committing. The
proof SHALL reference executable evidence in this repository (tests,
probes, measurements), not assertion alone.

### Scenario: rejection is concrete
- **WHEN** a reviewer reads the rejected/rewritten section
- **THEN** it names the specific defect (a status decision made on a pre-lock snapshot, and a mocked unique-violation test that did not exercise the live interleaving) and the replacement behavior

### Scenario: proof is reproducible
- **WHEN** a reviewer follows the proof references
- **THEN** the named tests exist and pass, and the concurrent-probe result is recorded with its command and observed outcome

### Scenario: required tests cross-checked
- **WHEN** a reviewer reads the coverage cross-check
- **THEN** the eligibility unit tests, the idempotency unit tests and the start → accept discount → confirm E2E are each named with their file paths

## Requirement: security write-up
The repository SHALL contain `SECURITY.md` explaining how the Part 1 bug
class is prevented across the application: parameterised queries, tenant
scoping as a layer that cannot be bypassed, boundary validation, the authz
model, and secrets handling with no secrets in Git. It SHALL map the
relevant OWASP Top 10 items to concrete code or tests, and SHALL list the
residual risks honestly.

### Scenario: prevention is structural
- **WHEN** a reviewer reads the tenant-scoping section
- **THEN** it points at the repository layer that requires the merchant id by type and at the test that pins a scope-less access path as impossible, rather than claiming per-route discipline

### Scenario: residuals disclosed
- **WHEN** a reviewer reads the residual list
- **THEN** it includes the absent OS image CVE scan, the tag-pinned node base images, the merchant-wide idempotency namespace, the absence of rate limiting, and the absence of database RLS with the compensating layer named

## Requirement: performance write-up
The repository SHALL contain `PERF.md` reporting the Core Web Vitals
reading for the cancellation page, the bundle discipline applied, and one
caching decision with its justification. Every number SHALL trace to
`docs/cwv-measurement.md` or to a measurement recorded in this change, and
known protocol limitations SHALL be carried forward, not dropped.

### Scenario: numbers are sourced
- **WHEN** a reviewer checks a figure in PERF.md
- **THEN** the same figure appears in the measurement record with its tool, version and method

### Scenario: caching decision justified
- **WHEN** a reviewer reads the caching section
- **THEN** it states the implemented policy, why it is safe for content-hashed assets and unsafe for HTML, and the observed response headers

## Requirement: optional technical answers
The repository SHALL contain `docs/technical-questions.md` answering Q3
(indexing), Q5 (auth and tenancy) and Q6 (idempotency). Answers SHALL be
grounded in this repository: Q3 SHALL name the shipped index and include a
real planner check, Q5 SHALL name where scoping lives, Q6 SHALL name the
key, its uniqueness scope and the serialization mechanism.

### Scenario: index answer is evidenced
- **WHEN** a reviewer reads Q3
- **THEN** the index definition matches `db/migrations/` and an EXPLAIN output recorded from the live database shows the planner's access path

### Scenario: no unshipped claims
- **WHEN** a reviewer reads any answer
- **THEN** anything not implemented is labeled as "would ship next" rather than described as existing
