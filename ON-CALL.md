# ON-CALL — cancellation-save slice

Scope: the API (`api`), the web UI (`web`, nginx) and Postgres (`db`) in
`docker-compose.yml`. Probes: `/healthz` = process liveness (no DB),
`/readyz` = database reachability. Knowing which one fails tells you which
half is broken before you read a log.

## First 15 minutes

**0–2 min — confirm the symptom and the blast radius.**

```bash
curl -s http://localhost:3000/healthz   # process alive?
curl -s http://localhost:3000/readyz    # database answering?
docker compose ps
```

- `healthz` 200 + `readyz` 503 → the database half is down, the app is up.
- Both fail → the API process or the host is down.
- Both 200 but users see errors → look at status codes: 401/403 are auth
  context, 409 is a state conflict (often correct behavior, not an outage).
- Note which tenants and which endpoints are affected. One merchant or all?

**2–5 min — what changed recently.**

```bash
docker compose logs api --tail 100
docker compose exec -T db psql -U postgres -d zenith \
  -c "SELECT version, applied_at FROM schema_migrations ORDER BY applied_at;"
```

- A migration applied just before the incident is the first suspect.
- Logs are message-only by design; an idle pg client error is logged and
  the process keeps serving (that is expected, not a crash).
- Compare the deployed commit with the last known good one.

**5–10 min — database side.**

```bash
docker compose exec -T db psql -U postgres -d zenith \
  -c "SELECT count(*) AS connections FROM pg_stat_activity;" \
  -c "SELECT pid, state, wait_event_type, left(query, 60) AS query
        FROM pg_stat_activity WHERE state <> 'idle';"
```

- The pg pool ceiling is the driver default (max 10) — saturation shows up
  as waiting clients, not as errors.
- Accept serializes on a row lock (`SELECT ... FOR UPDATE`). A long
  transaction blocks other accepts **on that subscription**; look for a
  stuck `idle in transaction` backend before blaming the app.
- Check the volume/host disk if writes fail.

**10–15 min — decide and capture.**

- Mitigate (roll the app back, restart a container, stop the offending
  traffic) or escalate. Do not run migrations during an incident without
  a plan.
- Save the evidence now: logs, `pg_stat_activity` output, the migration
  list, the deploy commit, the incident window in UTC. The postmortem
  needs it and memory fades.

## Rollback steps

**Roll the application back; keep the database forward.**

1. Deploy the previous known-good app version (previous image / revert the
   commit and rebuild). The web and API images are independent; roll back
   only what changed.
2. **Do not reverse the migration.** After the contract step the schema is
   forward-compatible with the previous code: an INSERT that omits
   `discount_percent` succeeds via `DEFAULT 0`. This is the expand/contract
   property (ADR 0004) and it was verified under traffic — see
   `docs/migrations.md` (`old_code_insert_default_ok: true`, 0 errors).
   Dropping the new columns/tables would break the newer code and destroy
   recorded outcomes.
3. Verify after rollback:

```bash
curl -s http://localhost:3000/healthz
curl -s http://localhost:3000/readyz
# a scoped read with a valid token must return only that tenant's rows
```

4. If the database itself must change (a bad migration mid-flight, data
   corruption): stop writes, then restore from backup following
   `docs/backup-restore.md`. That procedure is a **concept with no
   performed drill** — treat it as unproven, escalate, and never improvise
   a reverse migration under pressure.
5. Record what was rolled back, to which commit, and what stayed forward.

## Known failure modes in this slice

| Symptom | Likely cause | First move |
|---|---|---|
| `readyz` 503, `healthz` 200 | database down/unreachable | check `db` container and volume |
| 401 on the web page | dev token expired (24 h, dev only) | `docker compose run --rm dev-token` |
| 403 on subscriber endpoints | token lacks `subscriberId` | check the token's claims, not the data |
| 409 on accept | different key on an applied operation, cooldown, or a closed attempt — often correct | read the attempt state before treating it as an outage |
| accepts slow, reads fine | row-lock serialization or pool saturation | `pg_stat_activity`, look for `idle in transaction` |
| log line "idle pg client error" | a DB restart/terminate; the process keeps serving by design | confirm `readyz`, no action unless it repeats |

## Postmortem template

```markdown
# Postmortem — <incident title> — <YYYY-MM-DD>

## Summary
<2–3 sentences: what broke, for whom, for how long.>

## Impact
- Window (UTC): <start> – <end>
- Affected tenants/endpoints: <scope>
- Requests/errors: <counts or rate, with the source>
- Data loss: <none / what, and how it was recovered>

## Timeline (UTC)
- <hh:mm> first signal
- <hh:mm> detected by <who/what>
- <hh:mm> mitigation applied
- <hh:mm> resolved

## Root cause
<the actual cause, not the symptom. Five whys if useful.>

## What went well / what went wrong
- <detection, tooling, decisions>

## Action items
| Action | Owner | Due | Status |
|---|---|---|---|
| <concrete, verifiable> | <role> | <date> | open |

## Evidence
<links to logs, dashboards, commits, migration versions>
```

Blameless: the goal is a system that fails less, not a person to fault.
