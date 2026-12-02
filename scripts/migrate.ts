// Ordered migration runner (D024): applies db/migrations/*.sql in filename
// order, tracks versions in schema_migrations, one transaction per file.
// Re-running is a no-op. Dev stack runs this on container start.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "../src/db";

export async function runMigrations(only?: string[]): Promise<void> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    TEXT PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
  );
  // cwd-based: npm scripts run from the package root, the container WORKDIR
  // is /app — both layouts keep db/ at the root (compiled scripts live one
  // level deeper in dist/, so __dirname-relative paths would break).
  const dir = path.resolve(process.cwd(), "db", "migrations");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await pool.query<{ version: string }>(
    "SELECT version FROM schema_migrations",
  );
  const applied = new Set(rows.map((r) => r.version));

  for (const file of files) {
    if (applied.has(file)) continue;
    if (only && !only.includes(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    // CONCURRENTLY cannot run inside a transaction block, and node-pg sends
    // multi-statement text as one implicit transaction — so a directive file
    // holds exactly one statement and skips the wrapper (D042).
    const noTransaction = sql.startsWith("-- migrate: no-transaction");
    const client = await pool.connect();
    try {
      if (!noTransaction) await client.query("BEGIN");
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (version) VALUES ($1)",
        [file],
      );
      if (!noTransaction) await client.query("COMMIT");
      console.log(`applied ${file}`);
    } catch (err) {
      if (!noTransaction) await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
  console.log("migrations up to date");
}

async function main(): Promise<void> {
  await runMigrations();
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
