# ops-docs — living spec

Verified deliverable contract. Merged from the part-6-ops-docs change
(archive: `changes/archive/2026-12-02-part-6-ops-docs/`). Documentation
requirements only; runtime behavior specs are untouched.

not runtime behavior. The living behavior specs are untouched.

## ADDED Requirements

## Requirement: backup and restore concept
The repository SHALL contain `docs/backup-restore.md` stating a backup
frequency, a retention policy with explicit numbers, RPO/RTO targets, and
a restore procedure the team would actually run. Dev-stack commands SHALL
be runnable as written; production-shaped procedures SHALL be labeled as
concepts. The document SHALL state that no restore drill was performed
and that the dev stack runs no backup job.

### Scenario: concept completeness
- **WHEN** a reviewer reads docs/backup-restore.md
- **THEN** frequency, retention, RPO/RTO and a step-by-step restore procedure are all present, and the unproven-drill limit is stated explicitly

### Scenario: commands are real
- **WHEN** the documented dev-stack backup/restore commands are run against a scratch volume
- **THEN** they execute as written (command verification, not a data drill)

## Requirement: on-call runbook
The repository SHALL contain `ON-CALL.md` with a first-15-minutes
checklist, rollback steps, and a postmortem template. Every endpoint,
command and file the checklist references SHALL exist in the tree.
Rollback steps SHALL reference the migration rollback property (ADR 0004)
and its recorded evidence, and SHALL state when the database must NOT be
rolled back.

### Scenario: actionable checklist
- **WHEN** an on-call engineer follows the first-15-minutes checklist
- **THEN** every probe/command resolves against the shipped stack (/healthz, /readyz, compose logs, migration state)

### Scenario: safe rollback
- **WHEN** the app must roll back after the contract migration
- **THEN** the runbook rolls the app image back and keeps the database forward (old-code INSERT works via the DEFAULT), citing the recorded evidence

## Requirement: discoverable ops docs
README SHALL link both documents and its Status SHALL reflect the Part 6
delivery. All content SHALL be English, with no private paths or
harness metadata.

### Scenario: links resolve
- **WHEN** a reviewer follows the README ops links
- **THEN** both documents exist at the linked paths
