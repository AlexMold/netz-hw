import { pool } from "../db";

// D003: no scope-less data access. merchantId is required by the type AND
// guarded at runtime (JS callers, casts, future refactors).
export interface MerchantScope {
  merchantId: string;
}

// Rows are returned unvalidated (unknown): boundary validation belongs to
// the route layer (D004, task 7). The repository only guarantees scoping
// and parameterization.
export async function listOrders(
  scope: MerchantScope,
  status: string,
): Promise<unknown[]> {
  const merchantId =
    scope != null &&
    Object.hasOwn(scope, "merchantId") &&
    typeof scope.merchantId === "string"
      ? scope.merchantId.trim()
      : "";
  if (!merchantId) {
    throw new Error("listOrders requires a non-empty merchantId scope");
  }
  // Parameterized only: values never touch SQL text (Part 1 bug class).
  // Bounded and stably ordered (D027, orders-api delta): LIMIT 100 is a
  // documented demo assumption, not a tuned page size; ORDER BY id gives a
  // deterministic order without inventing a cursor contract.
  const result = await pool.query(
    "SELECT id, total_cents, status FROM orders WHERE merchant_id = $1 AND status = $2 ORDER BY id LIMIT 100",
    [merchantId, status],
  );
  return result.rows;
}
