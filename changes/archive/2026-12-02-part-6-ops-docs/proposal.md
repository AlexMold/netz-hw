# Part 6 — ops docs: backup/restore concept, on-call runbook

## Goal

Ship the Part 6 deliverables: a Postgres backup/restore concept (frequency,
retention, the restore procedure we would actually run) and a short
ON-CALL.md (first-15-minutes checklist, rollback steps, postmortem
template).

## Context

Part 2 converged: the migration rollback property is already proven
(`docs/migrations.md`, ADR 0004 — old-code INSERT after contract works via
the DEFAULT). What is missing is the operational half: no backup/restore
concept and no ON-CALL.md exist in the tree (gap audit 2026-12-02).
Docs-only change: no runtime behavior changes, so the living behavior
specs are untouched.

## Approach

Two deliverable files, every claim checked against the tree:

- `docs/backup-restore.md` — the concept: backup frequency, retention
  policy, RPO/RTO targets, and a concrete restore procedure (dev-stack
  commands that actually run here, plus the production-shaped procedure).
  **No restore drill is performed** (user decision D034) — the document
  states that plainly and separates the concept from performed work.
- `ON-CALL.md` — first-15-minutes checklist keyed to the shipped probes
  (/healthz liveness, /readyz readiness), rollback steps that reference
  ADR 0004 and the verified old-code compatibility, and a postmortem
  template.

Rejected alternatives:

- A performed pg_dump/restore drill with recorded evidence — stronger, but
  the user chose the concept-only deliverable (D034). Cost recorded: the
  restore procedure stays unproven.
- A separate rollback runbook file — ON-CALL.md already carries rollback
  steps per the deliverable shape, and docs/migrations.md carries the
  migration property; a third file would duplicate them.

## Decisions (logged)

- D034 (already active): Part 6 opens after Part 2 converges;
  backup/restore is a concept document, no drill performed.

## Notes

- English only; no private paths, usernames, or harness metadata.
- Dev-stack commands in the docs must be runnable as written (verified);
  production-shaped procedures are labeled as concepts, not as performed.
- The demo stack has no backup job and no WAL archiving — stated honestly,
  with what we would ship next.

## Annotations

Self-check A1–A6 (agent, 2026-12-02):

- A1: all three tasks have objectively checkable done-states (sections
  present, commands executed, links resolve). No unmeasurable task.
- A2: dependency order 1 → 2 → 3; the checkpoint sits after 1–2. No
  forward references.
- A3: docs-only, so the Testing Strategy is command verification + claim
  tracing + human review, stated explicitly instead of unit tests.
- A4: acceptance criteria are behavioral (a command runs, a link resolves,
  a limit is stated), not "good documentation".
- A5: no conflict with an active decision row — D034 authorizes exactly
  this scope (concept only, no drill) and the sequencing after converge.
  ADR 0004 is referenced, not contradicted.
- A6: every task traces to a requirement in the ops-docs delta. The
  change touches no runtime code; the living behavior specs stay untouched.
