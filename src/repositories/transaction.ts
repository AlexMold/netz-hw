import type { Pool, PoolClient } from "pg";

// One transaction per unit of work (D008): BEGIN -> fn(client) -> COMMIT,
// ROLLBACK on any throw, client always released. The pool is a parameter so
// tests can inject a mock without module tricks.
export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
