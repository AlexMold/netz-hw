import { pool } from "../db";

// Readiness probe (D027, health delta). Scope-free BY DESIGN: SELECT 1
// touches no tenant row, so the merchant-scoped repository rule (D003) has
// nothing to scope here. It lives in the repository layer so no route ever
// issues raw SQL.
export async function checkDatabaseReady(): Promise<void> {
	await pool.query("SELECT 1");
}
