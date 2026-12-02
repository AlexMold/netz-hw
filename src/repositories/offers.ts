import type { Pool } from "pg";

// Offer catalog is merchant-scoped (D010); reads bind merchant_id always.
export async function listActiveOffers(
  pool: Pool,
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
  pool: Pool,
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
