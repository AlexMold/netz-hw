// Live expand/contract demo (D021). The "table is in use" premise is
// CONSTRUCTED: seeded subscriptions + this simulated concurrent traffic.
// Premise and performed work are separated (FPF A.7); the recorded output
// is the evidence, pasted into docs/migrations.md.
//
// DEV ONLY: resets the feature schema (drops offer/attempt tables and the
// new columns) to replay the migration under traffic. Never run against a
// production database.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "../src/db";
import { runMigrations } from "./migrate";

const stats = { reads: 0, writes: 0, errors: 0 };
let running = true;

// Old-code shape: these statements never reference the new columns, so they
// must keep working through expand, backfill, and contract.
async function trafficLoop(): Promise<void> {
  while (running) {
    try {
      await pool.query(
        "SELECT id, status FROM subscriptions WHERE merchant_id = $1 AND id = $2",
        ["m-1", "sub-1"],
      );
      stats.reads++;
      await pool.query(
        "UPDATE subscriptions SET current_period_end = now() + interval '20 days' WHERE merchant_id = $1 AND id = $2",
        ["m-1", "sub-1"],
      );
      stats.writes++;
    } catch {
      stats.errors++;
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function step(file: string): Promise<void> {
  await runMigrations([file]);
  console.log(
    `step ${file}: traffic so far ${stats.reads} reads / ${stats.writes} writes / ${stats.errors} errors`,
  );
  await new Promise((r) => setTimeout(r, 300));
}

async function main(): Promise<void> {
  await runMigrations(["001_init.sql"]);
  const seed = await readFile(path.resolve(process.cwd(), "db", "seed.sql"), "utf8");
  await pool.query(seed);

  // Reset feature state so the migration replay is real (dev only).
  await pool.query(`
    DROP TABLE IF EXISTS cancellation_attempts;
    DROP TABLE IF EXISTS cancellation_offers;
    ALTER TABLE subscriptions DROP COLUMN IF EXISTS paused_until;
    ALTER TABLE subscriptions DROP COLUMN IF EXISTS discount_percent;
    DELETE FROM schema_migrations
      WHERE version IN ('002_expand.sql', '003_backfill.sql', '004_contract.sql');
  `);

  const traffic = trafficLoop();
  await step("002_expand.sql");   // expand: additive, nullable
  await step("003_backfill.sql"); // backfill: neutral values
  // (code switch deploys here — the app starts using the new columns)
  await step("004_contract.sql"); // contract: DEFAULT 0 + NOT NULL
  running = false;
  await traffic;

  // Restore the offer catalog after the replay (needs the expanded table).
  const seedOffers = await readFile(
    path.resolve(process.cwd(), "db", "seed-offers.sql"),
    "utf8",
  );
  await pool.query(seedOffers);

  // Rollback-safety proof: an old-code INSERT omitting discount_percent must
  // succeed after the contract, via the DEFAULT.
  await pool.query(`
    INSERT INTO subscriptions
      (id, merchant_id, subscriber_id, plan_id, status, current_period_start, current_period_end)
    VALUES
      ('sub-demo-insert', 'm-1', 's-1', 'p-1-basic', 'active', now(), now() + interval '30 days')
  `);
  const { rows } = await pool.query<{ discount_percent: number }>(
    "SELECT discount_percent FROM subscriptions WHERE id = 'sub-demo-insert'",
  );
  const defaultOk = rows[0]?.discount_percent === 0;
  await pool.query("DELETE FROM subscriptions WHERE id = 'sub-demo-insert'");

  console.log(
    JSON.stringify({ ...stats, old_code_insert_default_ok: defaultOk }),
  );
  if (stats.errors > 0 || !defaultOk) {
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
