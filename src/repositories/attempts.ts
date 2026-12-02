import type { Pool, PoolClient } from "pg";
import { type SubscriberScope, assertSubscriberScope } from "./scope";

export async function createAttempt(
  pool: Pool | PoolClient,
  scope: SubscriberScope,
  attemptId: string,
  subscriptionId: string,
): Promise<unknown> {
  const s = assertSubscriberScope(scope);
  const { rows } = await pool.query(
    `INSERT INTO cancellation_attempts
       (id, merchant_id, subscriber_id, subscription_id, status)
     VALUES ($1, $2, $3, $4, 'started')
     RETURNING *`,
    [attemptId, s.merchantId, s.subscriberId, subscriptionId],
  );
  return rows[0];
}

export async function getAttempt(
  pool: Pool | PoolClient,
  scope: SubscriberScope,
  attemptId: string,
): Promise<unknown | null> {
  const s = assertSubscriberScope(scope);
  const { rows } = await pool.query(
    `SELECT * FROM cancellation_attempts
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3`,
    [s.merchantId, s.subscriberId, attemptId],
  );
  return rows[0] ?? null;
}

// One open attempt per subscription (started or offer_accepted; the final
// states confirmed/abandoned are closed).
export async function getOpenAttempt(
  pool: Pool | PoolClient,
  scope: SubscriberScope,
  subscriptionId: string,
): Promise<unknown | null> {
  const s = assertSubscriberScope(scope);
  const { rows } = await pool.query(
    `SELECT * FROM cancellation_attempts
      WHERE merchant_id = $1 AND subscriber_id = $2 AND subscription_id = $3
        AND status IN ('started', 'offer_accepted')
      ORDER BY created_at DESC
      LIMIT 1`,
    [s.merchantId, s.subscriberId, subscriptionId],
  );
  return rows[0] ?? null;
}

export async function getAttemptByKey(
  pool: Pool | PoolClient,
  scope: SubscriberScope,
  key: string,
): Promise<unknown | null> {
  const s = assertSubscriberScope(scope);
  const { rows } = await pool.query(
    `SELECT * FROM cancellation_attempts
      WHERE merchant_id = $1 AND subscriber_id = $2 AND idempotency_key = $3`,
    [s.merchantId, s.subscriberId, key],
  );
  return rows[0] ?? null;
}

// Claims the idempotency-key slot AND records the acceptance in one UPDATE
// (D020): the WHERE idempotency_key IS NULL clause plus the unique
// (merchant_id, idempotency_key) constraint make the claim atomic. Returns
// null when the attempt already carries a key (replay/conflict path).
export async function setAcceptance(
  client: PoolClient,
  scope: SubscriberScope,
  attemptId: string,
  key: string,
  offerId: string,
  outcome: unknown,
): Promise<unknown | null> {
  const s = assertSubscriberScope(scope);
  const { rows } = await client.query(
    `UPDATE cancellation_attempts
        SET idempotency_key = $4, accepted_offer_id = $5, outcome = $6,
            status = 'offer_accepted'
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3
        AND idempotency_key IS NULL
      RETURNING *`,
    [s.merchantId, s.subscriberId, attemptId, key, offerId, outcome],
  );
  return rows[0] ?? null;
}

// State-based idempotent confirm: only non-final attempts move; a repeat
// returns null and the service replays the current state.
export async function confirmAttempt(
  client: PoolClient,
  scope: SubscriberScope,
  attemptId: string,
): Promise<unknown | null> {
  const s = assertSubscriberScope(scope);
  const { rows } = await client.query(
    `UPDATE cancellation_attempts
        SET status = 'confirmed', completed_at = now()
      WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3
        AND status IN ('started', 'offer_accepted')
      RETURNING *`,
    [s.merchantId, s.subscriberId, attemptId],
  );
  return rows[0] ?? null;
}

// Cooldown history (D019): outcome snapshots of accepted offers. The
// acceptance timestamp lives inside the outcome (acceptedAt) — no extra
// column needed.
export async function listAcceptedOutcomes(
  pool: Pool | PoolClient,
  scope: SubscriberScope,
  subscriptionId: string,
): Promise<unknown[]> {
  const s = assertSubscriberScope(scope);
  const { rows } = await pool.query(
    `SELECT outcome FROM cancellation_attempts
      WHERE merchant_id = $1 AND subscriber_id = $2 AND subscription_id = $3
        AND status = 'offer_accepted' AND outcome IS NOT NULL`,
    [s.merchantId, s.subscriberId, subscriptionId],
  );
  return rows;
}
