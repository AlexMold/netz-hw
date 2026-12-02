// Dev-only seed runner: applies db/seed.sql (base) + db/seed-offers.sql
// (catalog, requires the expand migration). Idempotent. NOT a migration;
// production would never auto-seed. The dev compose stack runs it on start.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "../src/db";

async function main(): Promise<void> {
  for (const file of ["seed.sql", "seed-offers.sql"]) {
    // cwd-based, same rationale as migrate.ts (npm root / container WORKDIR).
    const sql = await readFile(path.resolve(process.cwd(), "db", file), "utf8");
    await pool.query(sql);
  }
  console.log("seed applied (idempotent)");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
