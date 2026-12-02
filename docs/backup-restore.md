# Backup and restore — Postgres concept

**Status: concept, not a performed drill.** No restore drill against real
data was run for this assessment (user decision D034). The dev-stack
commands below were verified to *execute* on a scratch database
(2026-12-02); that is command verification, not evidence of a recovery
procedure or a measured RTO. Numbers here are a chosen policy, not
measurements.

## What exists today (honest baseline)

- One Postgres 16 instance in `docker-compose.yml`, data on the named
  volume `pgdata`, loopback-only port.
- **No backup job, no WAL archiving, no replication, no offsite copy.**
  Losing the volume loses the data. The dev stack is disposable by design
  (seed + migrations recreate it).
- Migrations are tracked in `schema_migrations`, which is what a restore
  must be checked against (see below).

## Production concept

### Frequency

| Layer | Cadence | Purpose |
|---|---|---|
| Logical base backup (`pg_dump --format=custom`) | nightly, off-peak | full logical copy, portable across minor versions |
| Physical base backup (`pg_basebackup`) | weekly | faster restore of a large database |
| WAL archiving (`archive_mode=on`, `archive_command` to object storage) | continuous | point-in-time recovery between base backups |

WAL archiving is the part that makes the RPO small; a nightly dump alone
would lose up to a day of writes.

### Retention (chosen policy, documented assumption)

- 7 daily backups, 4 weekly, 12 monthly.
- WAL segments kept at least as long as the oldest retained base backup
  they must replay from, plus the retention window.
- Backups encrypted at rest, stored offsite (different failure domain from
  the primary), access audited.
- A backup is not a backup until a restore from it has succeeded — hence
  the quarterly drill below.

### Targets (not measured)

- **RPO ≤ 5 minutes** — bounded by the WAL archive interval.
- **RTO ≤ 30 minutes** for a single-instance restore to a fresh instance.
- Both are targets to be proven by a drill, not claims about this repo.

### Restore procedure we would actually run (production shape)

1. **Declare and freeze.** Stop writes to the primary (or accept the loss
   window); note the target recovery time.
2. **Provision a fresh instance** — never restore over the live one.
   Same major version, same extensions.
3. **Restore the latest base backup** before the target time
   (`pg_restore` for a logical dump, or the physical base backup).
4. **Replay WAL to the target timestamp** (`recovery_target_time`,
   `restore_command`) when PITR is needed; otherwise start from the dump.
5. **Verify before cut-over:**
   - `schema_migrations` matches the version the app expects;
   - row counts per table against the last known good metrics;
   - tenant-scope sanity: a merchant token sees only its own rows
     (the isolation property the app depends on);
   - the app's readiness probe answers 200 against the restored instance.
6. **Cut over** the connection string / DNS to the restored instance.
7. **Keep the old instance read-only** until the new one is confirmed,
   then decommission it. Never delete the only copy of the incident data.
8. **Record the drill**: actual RPO/RTO, what broke, what to fix.

### Dev-stack procedure (concrete, command-verified)

`BACKUP_DIR` must point **outside the repository** — a dump contains row
data and must never be committed.

```bash
export BACKUP_DIR=<directory outside the repo>

# 1. Logical backup of the dev database
docker compose exec -T db pg_dump -U postgres -d zenith \
  > "$BACKUP_DIR/zenith-$(date +%F).sql"

# 2. Restore into a SCRATCH database (never over the live one)
docker compose exec -T db psql -U postgres -d postgres \
  -c "CREATE DATABASE zenith_restore_check;"
docker compose exec -T db psql -U postgres -d zenith_restore_check \
  < "$BACKUP_DIR/zenith-$(date +%F).sql"

# 3. Verify: schema version and row counts survived the round trip
docker compose exec -T db psql -U postgres -d zenith_restore_check \
  -c "SELECT version FROM schema_migrations ORDER BY version;" \
  -c "SELECT count(*) AS subscriptions FROM subscriptions;" \
  -c "SELECT count(*) AS orders FROM orders;"

# 4. Drop the scratch database
docker compose exec -T db psql -U postgres -d postgres \
  -c "DROP DATABASE zenith_restore_check;"
```

Verified 2026-12-02 (re-verified after the D042 index change): these
commands executed against the compose stack; the dump was 12,328 B, the
scratch database held the same six migration versions, the same row counts
(2 subscriptions, 3 orders) and the same index state (`orders_pkey` +
`orders_merchant_status_id_idx`) as the source, and was dropped afterwards.
The live demo data was not touched. This proves the commands run — it does
not prove a recovery time or a production restore.

## What we would ship next

- A scheduled backup job and WAL archiving (the concept above, implemented
  and monitored), with alerting on archive lag.
- A **performed quarterly restore drill** into a staging stack, with the
  actual RPO/RTO recorded — replacing the targets above with numbers.
- Offsite encrypted storage with access audit, and a tested retention
  pruning job.
- Restore verification automated (counts + `schema_migrations` + a
  tenant-scope probe) as a gate before cut-over.
