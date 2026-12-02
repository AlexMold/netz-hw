import { beforeEach, describe, expect, it, vi } from "vitest";

// Migration runner (D024, schema-migrations delta): ordered application,
// one transaction per file, tracked versions, re-run is a no-op.
const mocks = vi.hoisted(() => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
  poolQuery: vi.fn(),
  connect: vi.fn(),
  clientQuery: vi.fn(),
  release: vi.fn(),
  end: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({
  readdir: mocks.readdir,
  readFile: mocks.readFile,
}));
vi.mock("../src/db", () => ({
  pool: { query: mocks.poolQuery, connect: mocks.connect, end: mocks.end },
}));

import { runMigrations } from "../scripts/migrate";

const FILES = ["002_expand.sql", "001_init.sql", "003_backfill.sql"];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readdir.mockResolvedValue(FILES);
  mocks.readFile.mockImplementation(
    async (p: string) => `-- sql for ${String(p).split("/").pop()}`,
  );
  mocks.poolQuery.mockImplementation(async (sql: string) =>
    sql.startsWith("SELECT version") ? { rows: [] } : { rows: [] },
  );
  mocks.connect.mockResolvedValue({
    query: mocks.clientQuery,
    release: mocks.release,
  });
  mocks.clientQuery.mockResolvedValue({ rows: [] });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("runMigrations (D024)", () => {
  it("applies every pending file in filename order, one transaction each", async () => {
    await runMigrations();

    expect(mocks.readdir).toHaveBeenCalledTimes(1);
    // Sorted, not the order the directory listing returned.
    expect(mocks.readFile.mock.calls.map((c) => String(c[0]).split("/").pop())).toEqual([
      "001_init.sql",
      "002_expand.sql",
      "003_backfill.sql",
    ]);
    expect(mocks.connect).toHaveBeenCalledTimes(3);
    expect(mocks.release).toHaveBeenCalledTimes(3);

    const statements = mocks.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements).toEqual([
      "BEGIN",
      "-- sql for 001_init.sql",
      "INSERT INTO schema_migrations (version) VALUES ($1)",
      "COMMIT",
      "BEGIN",
      "-- sql for 002_expand.sql",
      "INSERT INTO schema_migrations (version) VALUES ($1)",
      "COMMIT",
      "BEGIN",
      "-- sql for 003_backfill.sql",
      "INSERT INTO schema_migrations (version) VALUES ($1)",
      "COMMIT",
    ]);
    // Each version is bound as a parameter, never interpolated.
    const inserts = mocks.clientQuery.mock.calls.filter((c) =>
      String(c[0]).startsWith("INSERT INTO schema_migrations"),
    );
    expect(inserts.map((c) => c[1])).toEqual([
      ["001_init.sql"],
      ["002_expand.sql"],
      ["003_backfill.sql"],
    ]);
  });

  it("creates the tracking table before reading applied versions", async () => {
    await runMigrations();
    const first = String(mocks.poolQuery.mock.calls[0]?.[0]);
    expect(first).toContain("CREATE TABLE IF NOT EXISTS schema_migrations");
    expect(String(mocks.poolQuery.mock.calls[1]?.[0])).toContain(
      "SELECT version FROM schema_migrations",
    );
  });

  it("re-run is a no-op when every version is already applied", async () => {
    mocks.poolQuery.mockImplementation(async (sql: string) =>
      sql.startsWith("SELECT version")
        ? { rows: FILES.map((version) => ({ version })) }
        : { rows: [] },
    );
    await runMigrations();
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.readFile).not.toHaveBeenCalled();
    expect(mocks.clientQuery).not.toHaveBeenCalled();
  });

  it("rolls back and rethrows when a file fails, without recording its version", async () => {
    mocks.clientQuery.mockImplementation(async (sql: string) => {
      if (String(sql).includes("001_init")) throw new Error("syntax error");
      return { rows: [] };
    });
    await expect(runMigrations()).rejects.toThrow("syntax error");
    const statements = mocks.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements).toContain("ROLLBACK");
    expect(statements).not.toContain("COMMIT");
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });
});
