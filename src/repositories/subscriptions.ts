import type { Pool, PoolClient } from "pg";
import { type SubscriberScope, assertSubscriberScope } from "./scope";

// Rows are returned unvalidated (unknown): boundary validation belongs to
// the route/service layer (D004). The repository guarantees scoping and
// parameterization only.

export async function getSubscription(
  pool: Pool,
  scope: SubscriberScope,
  id: string,
): Promise<unknown | null> {
  const s = assertSubscriberScope(scope);
  const { rows } = await pool.query(
    `SELECT id, merchant_id, subscriber_id, plan_id, status,
            current_period_start, current_period_end, paused_until,
            discount_percent, created_at
       FROM subscriptions
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3`,
    [s.merchantId, s.subscriberId, id],
  );
  return rows[0] ?? null;
}

// Row lock for the accept transaction (D008): serializes concurrent accepts
// with different idempotency keys. Must run inside withTransaction.
export async function lockSubscription(
  client: PoolClient,
  scope: SubscriberScope,
  id: string,
): Promise<unknown | null> {
  const s = assertSubscriberScope(scope);
  const { rows } = await client.query(
    `SELECT id, status, plan_id, discount_percent, paused_until
       FROM subscriptions
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3
      FOR UPDATE`,
    [s.merchantId, s.subscriberId, id],
  );
  return rows[0] ?? null;
}

export async function applyPause(
  client: PoolClient,
  scope: SubscriberScope,
  id: string,
  pausedUntil: Date,
): Promise<void> {
  const s = assertSubscriberScope(scope);
  await client.query(
    `UPDATE subscriptions SET status = 'paused', paused_until = $4
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3`,
    [s.merchantId, s.subscriberId, id, pausedUntil],
  );
}

export async function applyDowngrade(
  client: PoolClient,
  scope: SubscriberScope,
  id: string,
  planId: string,
): Promise<void> {
  const s = assertSubscriberScope(scope);
  await client.query(
    `UPDATE subscriptions SET plan_id = $4
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3`,
    [s.merchantId, s.subscriberId, id, planId],
  );
}

export async function applyDiscount(
  client: PoolClient,
  scope: SubscriberScope,
  id: string,
  percent: number,
): Promise<void> {
  const s = assertSubscriberScope(scope);
  await client.query(
    `UPDATE subscriptions SET discount_percent = $4
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3`,
    [s.merchantId, s.subscriberId, id, percent],
  );
}

export async function cancelSubscription(
  client: PoolClient,
  scope: SubscriberScope,
  id: string,
): Promise<void> {
  const s = assertSubscriberScope(scope);
  await client.query(
    `UPDATE subscriptions SET status = 'cancelled'
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3`,
    [s.merchantId, s.subscriberId, id],
  );
}
