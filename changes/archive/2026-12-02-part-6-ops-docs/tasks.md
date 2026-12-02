# Tasks — part-6-ops-docs

Docs-only change (D034). One task at a time; gates stay green (no runtime
code changes expected). Human checkpoint after tasks 1–2.

## Tasks

### 1. Backup/restore concept — risk: normal, size: S
- [x] Write `docs/backup-restore.md`: frequency (logical dump cadence + WAL archiving/PITR for production), retention policy with explicit numbers, RPO/RTO targets, and the restore procedure we would actually run — concrete dev-stack commands (verified runnable) plus the production-shaped procedure (restore to a fresh instance, verify row counts and `schema_migrations`, cut over). State plainly that NO restore drill was performed (D034) and that the dev stack has no backup job.
Acceptance: frequency + retention + restore procedure all present with explicit numbers/commands · dev-stack commands verified runnable · the "no drill performed" limit stated, not hidden · Verify: run the documented dev commands on a scratch volume + manual review · Depends: none · Files: `docs/backup-restore.md`
Done 2026-12-02: concept shipped — nightly logical + weekly physical base backups, continuous WAL archiving; retention 7 daily / 4 weekly / 12 monthly (chosen policy, labeled); RPO ≤ 5 min / RTO ≤ 30 min as TARGETS, not measurements; an 8-step production restore procedure (fresh instance, verify schema_migrations + counts + tenant scope + readiness, cut over, keep the old copy). Honest baseline: the dev stack has no backup job, no WAL archiving, no offsite copy. Command verification performed on a scratch database: pg_dump 12,198 B → restored into zenith_restore_check → 4 migration versions, 2 subscriptions, 3 orders (identical to the source) → scratch dropped, dump removed; live demo data untouched. The doc states plainly that no restore drill was performed (D034) and that command verification is not recovery evidence. BACKUP_DIR must point outside the repo — a dump carries row data.

### 2. ON-CALL.md — risk: normal, size: S
- [x] Write `ON-CALL.md`: first-15-minutes checklist keyed to the shipped probes and logs (/healthz vs /readyz, message-only logs, pool ceiling, recent deploy/migration), rollback steps (roll the app image back; the DB stays forward-compatible per ADR 0004 and the verified old-code INSERT property; when NOT to roll back the DB), and a postmortem template (timeline, impact, root cause, action items with owners).
Acceptance: checklist actionable against this tree (every command/endpoint exists) · rollback steps reference ADR 0004 and the recorded evidence · postmortem template present · Verify: manual review + command existence check · Depends: 1 · Files: `ON-CALL.md`
Done 2026-12-02: time-boxed first-15-minutes checklist (probe split healthz/readyz, recent-change check via logs + schema_migrations, DB side via pg_stat_activity with the pool ceiling and the FOR UPDATE serialization named, decide-and-capture). Rollback: roll the app back, keep the DB forward (ADR 0004 + the recorded old_code_insert_default_ok evidence), never improvise a reverse migration; a DB restore points at the unproven concept doc and escalates. Known-failure-mode table includes the dev-token expiry and the "409 is often correct behavior" case. Blameless postmortem template with owners/dates. Every command verified to execute against the live stack (probes 200, both psql queries run, dev-token service exists); every referenced file exists.

### Checkpoint after tasks 1–2
- [x] gates green · both documents reviewed by the human · claims match the tree

### 3. README integration + final claim check — risk: normal, size: S
- [x] Link both documents from README (ops section), update Status (Part 6 delivered), and re-check every claim in the two new docs against the tree and recorded evidence (no private paths, English only).
Acceptance: README links resolve · Status matches · every command/endpoint/number in the new docs traced to the tree or to recorded evidence · Verify: manual review + link/command check · Depends: 2 · Files: `README.md`
Done 2026-12-02: README gains an Operations section linking ON-CALL.md, docs/backup-restore.md and docs/migrations.md; the layout lists ON-CALL.md; Status records Part 6 converged. All four links verified to resolve; every endpoint/command/file referenced by the new docs verified against the tree (probes 200, psql queries executed, dev-token service exists, ADR 0004 present). Privacy scan clean. Human review of both documents happened before this task (user: keep as is); no extra work added.

## Testing Strategy

Docs-only: no unit tests. Verification is (a) running the documented
dev-stack commands on a scratch volume so the restore procedure is at
least command-verified (NOT a drill on real data, D034), (b) checking every
referenced endpoint/command/file exists, (c) gates stay green, (d) human
review at the checkpoint.

## Discovered Tasks

(empty until execution finds work the change did not cover)

## Converge (2026-12-02)

All three tasks [x]; checkpoint approved by the user after reading both
documents. Gates re-run green (162 api + 20 web tests, lint, typecheck,
builds). Docs-only change: no runtime behavior changed, so the behavior
specs are untouched; the ops-docs delta merged into specs/ops-docs/.
Archived to changes/archive/2026-12-02-part-6-ops-docs/.
