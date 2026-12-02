// Dev-only seed runner: applies db/seed.sql (idempotent). NOT a migration;
// production would never auto-seed. The dev compose stack runs it on start.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "../src/db";

async function main(): Promise<void> {
  // cwd-based, same rationale as migrate.ts (npm root / container WORKDIR).
  const sql = await readFile(path.resolve(process.cwd(), "db", "seed.sql"), "utf8");
  await pool.query(sql);
  console.log("seed applied (idempotent)");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
