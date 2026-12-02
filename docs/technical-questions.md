# Technical questions — Q3, Q5, Q6

Answered against this repository. Anything not shipped is labeled.

## Q3 — indexing the tenant-scoped orders query

**Shipped:** `orders_merchant_status_id_idx ON orders (merchant_id, status, id)`
(`005_orders_covering_index.sql`, created CONCURRENTLY). The original
`(merchant_id, status)` index from `001_init.sql` was dropped in
`006_drop_superseded_index.sql` — its prefix is covered. The query is
`WHERE merchant_id = $1 AND status = $2 ORDER BY id LIMIT 100`.

**Column order:** both predicates are equality, so either order seeks the
same range; tenant first because it is the mandatory scope on every query
(ADR 0002) and the column that partitions the data. `status` second narrows
within one tenant. **`id` third** is what lets the index serve
`ORDER BY id LIMIT 100` without a sort — the two-column version could not.

**Confirming the planner uses it:** `EXPLAIN (ANALYZE, BUFFERS)`, not
`EXPLAIN` alone — estimates lie. Measured at 200k rows inside a rolled-back
transaction (demo data untouched), before and after:

| Case | Plan | Time |
|---|---|---|
| before, dense predicate (m-1/paid ≈ 50k rows) | `Index Scan using orders_pkey` + Filter, 694 rows removed | 0.086 ms |
| before, selective (m-3/paid, 5 rows) | two-column index + **Sort** for `ORDER BY id` | 0.038 ms |
| before, selective with a poor estimate (1 matching row) | full PK walk, **200,002 rows removed by filter** | **15.3 ms** |
| after, dense | covering index, Index Cond, **no Filter, no Sort** | 0.051 ms |
| after, selective | covering index, Index Cond, **no Sort** | 0.021 ms |

**Why the change was earned (measured, not theory):** with `ORDER BY id
LIMIT 100` (D027) the planner prefers the primary key to avoid a sort. When
the predicate is selective but the estimate is off, that choice degrades to
a full index walk. Adding `id` third makes one index satisfy both the
predicate and the ordering. Found by measurement, recorded as D041, shipped
as D042 after an independent audit ranked it the main review risk.

**Operational note:** CONCURRENTLY cannot run inside a transaction block, so
005/006 carry a `-- migrate: no-transaction` directive and one statement
each. A failed build leaves an INVALID index that `IF NOT EXISTS` will not
replace — `DROP INDEX CONCURRENTLY` it, then re-run.

## Q5 — session vs JWT, and where tenant scoping must live

**Chosen: subscriber-scoped JWT** (ADR 0001, D018). Stateless verification,
no session store to share across instances, and the scope travels in
verified claims (`merchantId`, optional `subscriberId`). Contract: pinned
HS256, `iss`/`aud` fixed, `exp − iat ≤ 24 h`, `iat ≤ now + 60 s`, id format
checked.

**Tradeoff:** revocation is hard — a stolen token is valid until it
expires; the 24 h cap is the bound, and there is no revocation list
(disclosed in SECURITY.md). A server-side session revokes instantly and
suits a browser-only product, at the cost of shared state and CSRF
protection for cookie auth. A real product would pair short-lived access
tokens with refresh + revocation.

**Where scoping must live:** in the **data-access layer**, not in routes.
Per-route discipline is bypassed by the next endpoint someone adds. Here:

- scope comes only from verified claims; a client-supplied `merchantId` is
  ignored (`tests/orders-route.test.ts`);
- repository functions require the scope **by type** and guard it at
  runtime — `assertSubscriberScope` throws on missing/empty/whitespace/
  inherited ids before any query (`src/repositories/scope.ts`,
  `tests/repos.test.ts`);
- every query binds `merchant_id` (and `subscriber_id` where applicable) as
  a parameter; there is no scope-less access path.

Defense-in-depth would add Postgres RLS so the database enforces tenancy
even if a future query forgets the predicate. Not shipped; the repository
layer is the compensating control (ADR 0002).

## Q6 — idempotency under retries and duplicate webhooks

**Key:** a client-generated `Idempotency-Key` header, opaque ≤ 128 chars,
**one per logical operation**. The UI mints `crypto.randomUUID()` once and
reuses it on retry; choosing a different offer starts a new operation with
a new key (D030). Missing key → 400.

**Where uniqueness lives:** a DB unique on `(merchant_id, idempotency_key)`
— transport dedup, not a business rule (D020, ADR 0003).

**Order inside one transaction** (`src/services/cancellation.ts`):
lock the subscription `FOR UPDATE` → re-read the attempt → re-check the
domain invariant → claim the key slot → apply the effect → record the
outcome snapshot. **Every** key/status decision is made post-lock; two
separate race windows were found and closed by making that true
(VERIFICATION.md).

**Semantics:** same key → 200 replay of the stored outcome, no second
effect; different key on an applied operation → 409; every replay binds the
key to the attempt id in the path, so a key committed on another attempt
cannot return that attempt's outcome. Proven by 21 unit tests and live
concurrent probes (8-way same-key → 8×200, discount applied once).

**Duplicate webhooks:** same shape, different key source — use the
provider's event id, persisted in a dedup table with a unique constraint.
Claim the slot **before** (or in the same transaction as) the effect, so a
redelivery finds it taken and skips. At-least-once delivery plus an
idempotent consumer is the contract; the discount effect here is already
guarded by a domain invariant as a second layer, so a dedup miss still
cannot stack the discount.
