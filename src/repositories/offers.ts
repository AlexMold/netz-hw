import type { Pool, PoolClient } from "pg";

// Offer catalog is merchant-scoped (D010); reads bind merchant_id always.
// Reads accept a transaction client too (Pool | PoolClient) so services can
// read consistently inside withTransaction.
export async function listActiveOffers(
  pool: Pool | PoolClient,
  merchantId: string,
): Promise<unknown[]> {
  if (typeof merchantId !== "string" || !merchantId.trim()) {
    throw new Error("listActiveOffers requires a non-empty merchantId");
  }
  const { rows } = await pool.query(
    `SELECT id, merchant_id, type, params, is_active, priority
       FROM cancellation_offers
      WHERE merchant_id = $1 AND is_active = true
      ORDER BY priority`,
    [merchantId.trim()],
  );
  return rows;
}

export async function getOffer(
  pool: Pool | PoolClient,
  merchantId: string,
  offerId: string,
): Promise<unknown | null> {
  if (typeof merchantId !== "string" || !merchantId.trim()) {
    throw new Error("getOffer requires a non-empty merchantId");
  }
  const { rows } = await pool.query(
    `SELECT id, merchant_id, type, params, is_active, priority
       FROM cancellation_offers
      WHERE merchant_id = $1 AND id = $2`,
    [merchantId.trim(), offerId],
  );
  return rows[0] ?? null;
}

// Plan catalog for the downgrade eligibility check (D019).
export async function listPlans(
  pool: Pool | PoolClient,
  merchantId: string,
): Promise<unknown[]> {
  if (typeof merchantId !== "string" || !merchantId.trim()) {
    throw new Error("listPlans requires a non-empty merchantId");
  }
  const { rows } = await pool.query(
    "SELECT id, price_cents, is_active FROM plans WHERE merchant_id = $1",
    [merchantId.trim()],
  );
  return rows;
}
