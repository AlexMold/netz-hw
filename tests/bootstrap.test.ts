import { afterEach, describe, expect, it, vi } from "vitest";

// Env guards (review F2 carry): db.ts and auth.ts must fail fast at import
// when their required env is missing — never run with a silent undefined.
describe("env bootstrap guards", () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
    vi.resetModules();
  });

  it("db pool throws at import when DATABASE_URL is unset", async () => {
    delete process.env.DATABASE_URL;
    vi.resetModules();
    await expect(import("../src/db.js")).rejects.toThrow("DATABASE_URL is not set");
  });

  it("auth middleware throws at import when JWT_SECRET is unset", async () => {
    delete process.env.JWT_SECRET;
    vi.resetModules();
    await expect(import("../src/middleware/auth.js")).rejects.toThrow(
      "JWT_SECRET",
    );
  });

  it("auth middleware throws at import when JWT_SECRET is shorter than 32 chars", async () => {
    process.env.JWT_SECRET = "too-short";
    vi.resetModules();
    await expect(import("../src/middleware/auth.js")).rejects.toThrow(
      "at least 32",
    );
  });
});
