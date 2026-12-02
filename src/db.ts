import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// Single shared pool; every query must go through the repository layer,
// never through raw SQL in routes.
export const pool = new Pool({ connectionString });

// Idle clients re-emit errors on the pool (pg-pool); an 'error' event with
// no listener throws and kills the process (db restart, sleep/resume,
// admin terminate). Log message-only and keep serving (ship review C4).
pool.on("error", (err) => {
  console.error("idle pg client error", err.message);
});
