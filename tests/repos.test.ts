import type { Pool, PoolClient } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyDiscount,
  applyDowngrade,
  applyPause,
  cancelSubscription,
  getSubscription,
  lockSubscription,
} from "../src/repositories/subscriptions";
import { checkDatabaseReady } from "../src/repositories/health";
import { listActiveOffers } from "../src/repositories/offers";
import {
  confirmAttempt,
  createAttempt,
  getOpenAttempt,
  setAcceptance,
} from "../src/repositories/attempts";
import { assertSubscriberScope } from "../src/repositories/scope";
import { withTransaction } from "../src/repositories/transaction";

const scope = { merchantId: "m-1", subscriberId: "s-1" };

// checkDatabaseReady reads the module-level pool (no injection point), so the
// db module is mocked for that test; every other test injects its own pool.
const { probeQuery } = vi.hoisted(() => ({ probeQuery: vi.fn() }));
vi.mock("../src/db", () => ({ pool: { query: probeQuery } }));

function mockPool() {
  const client = { query: vi.fn(), release: vi.fn() };
  const pool = {
    query: vi.fn().mockResolvedValue({ rows: [] }),
    connect: vi.fn().mockResolvedValue(client),
  };
  return { pool: pool as unknown as Pool, client: client as unknown as PoolClient, clientQuery: client.query, poolQuery: pool.query, connect: pool.connect, release: client.release };
}


function firstCall(fn: { mock: { calls: unknown[][] } }): unknown[] {
  const call = fn.mock.calls[0];
  if (!call) throw new Error("expected at least one call");
  return call;
}

let m: ReturnType<typeof mockPool>;
beforeEach(() => {
  m = mockPool();
  probeQuery.mockReset();
  probeQuery.mockResolvedValue({ rows: [] });
});

describe("subscriber scope guard (D003)", () => {
  it("rejects missing, empty, whitespace, and inherited ids before any query", async () => {
    const bad = [
      { merchantId: "", subscriberId: "s-1" },
      { merchantId: "m-1", subscriberId: "   " },
      Object.create({ merchantId: "m-1", subscriberId: "s-1" }),
    ];
    for (const scope of bad) {
      await expect(getSubscription(m.pool, scope, "sub-1")).rejects.toThrow("scope");
    }
    // @ts-expect-error subscriberId is required by type
    await expect(getSubscription(m.pool, { merchantId: "m-1" }, "sub-1")).rejects.toThrow("scope");
    expect(m.poolQuery).not.toHaveBeenCalled();
  });

  it("trims padded ids", () => {
    expect(assertSubscriberScope({ merchantId: " m-1 ", subscriberId: " s-1 " })).toEqual({
      merchantId: "m-1",
      subscriberId: "s-1",
    });
  });
});

describe("subscriptions repository", () => {
  it("getSubscription binds merchant AND subscriber AND id", async () => {
    m.poolQuery.mockResolvedValue({ rows: [{ id: "sub-1" }] });
    const row = await getSubscription(m.pool, scope, "sub-1");
    expect(row).toEqual({ id: "sub-1" });
    const [sql, values] = firstCall(m.poolQuery);
    expect(sql).toContain("merchant_id = $1 AND subscriber_id = $2 AND id = $3");
    expect(values).toEqual(["m-1", "s-1", "sub-1"]);
  });

  it("lockSubscription issues FOR UPDATE on the transaction client", async () => {
    m.clientQuery.mockResolvedValue({ rows: [{ id: "sub-1" }] });
    await lockSubscription(m.client, scope, "sub-1");
    const [sql, values] = firstCall(m.clientQuery);
    expect(sql).toContain("FOR UPDATE");
    expect(values).toEqual(["m-1", "s-1", "sub-1"]);
  });

  it("cancelSubscription is scoped and parameterized", async () => {
    m.clientQuery.mockResolvedValue({ rows: [] });
    await cancelSubscription(m.client, scope, "sub-1");
    const [sql, values] = firstCall(m.clientQuery);
    expect(sql).toContain("status = 'cancelled'");
    expect(sql).toContain("merchant_id = $1 AND subscriber_id = $2");
    expect(values).toEqual(["m-1", "s-1", "sub-1"]);
  });
});

describe("withTransaction (D008)", () => {
  it("BEGIN -> work -> COMMIT, client released", async () => {
    m.clientQuery.mockResolvedValue({ rows: [] });
    const result = await withTransaction(m.pool, async (client) => {
      await client.query("SELECT 1");
      return 42;
    });
    expect(result).toBe(42);
    const statements = m.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements[0]).toBe("BEGIN");
    expect(statements.at(-1)).toBe("COMMIT");
    expect(m.release).toHaveBeenCalledTimes(1);
  });

  it("ROLLBACK on throw, client still released, error rethrown", async () => {
    m.clientQuery.mockResolvedValue({ rows: [] });
    await expect(
      withTransaction(m.pool, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const statements = m.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements).toContain("ROLLBACK");
    expect(statements).not.toContain("COMMIT");
    expect(m.release).toHaveBeenCalledTimes(1);
  });
});

describe("offers repository", () => {
  it("lists active offers scoped to the merchant, priority-ordered", async () => {
    await listActiveOffers(m.pool, "m-1");
    const [sql, values] = firstCall(m.poolQuery);
    expect(sql).toContain("merchant_id = $1 AND is_active = true");
    expect(sql).toContain("ORDER BY priority");
    expect(values).toEqual(["m-1"]);
  });

  it("rejects an empty merchantId before any query", async () => {
    await expect(listActiveOffers(m.pool, "  ")).rejects.toThrow("merchantId");
    expect(m.poolQuery).not.toHaveBeenCalled();
  });
});

describe("attempts repository", () => {
  it("createAttempt inserts status started with full scope", async () => {
    m.poolQuery.mockResolvedValue({ rows: [{ id: "a-1" }] });
    await createAttempt(m.pool, scope, "a-1", "sub-1");
    const [sql, values] = firstCall(m.poolQuery);
    expect(sql).toContain("'started'");
    expect(values).toEqual(["a-1", "m-1", "s-1", "sub-1"]);
  });

  it("getOpenAttempt only matches non-final states", async () => {
    await getOpenAttempt(m.pool, scope, "sub-1");
    const [sql] = firstCall(m.poolQuery);
    expect(sql).toContain("status IN ('started', 'offer_accepted')");
  });

  it("setAcceptance claims the key slot atomically (IS NULL + RETURNING)", async () => {
    m.clientQuery.mockResolvedValue({ rows: [{ id: "a-1" }] });
    await setAcceptance(m.client, scope, "a-1", "key-1", "o-disc", { percent: 20 });
    const [sql, values] = firstCall(m.clientQuery);
    expect(sql).toContain("idempotency_key IS NULL");
    expect(sql).toContain("RETURNING *");
    expect(values).toEqual(["m-1", "s-1", "a-1", "key-1", "o-disc", { percent: 20 }]);
  });

  it("confirmAttempt only moves non-final attempts", async () => {
    m.clientQuery.mockResolvedValue({ rows: [] });
    const result = await confirmAttempt(m.client, scope, "a-1");
    expect(result).toBeNull();
    const [sql] = firstCall(m.clientQuery);
    expect(sql).toContain("status IN ('started', 'offer_accepted')");
    expect(sql).toContain("completed_at = now()");
  });
});

// Ship test-F3: the offer effects were asserted as mocked service calls only,
// so a wrong column name would pass. These pin the actual SQL and binding.
describe("subscription effect SQL (subscriptions delta)", () => {
  it("applyPause sets status paused and binds paused_until with full scope", async () => {
    const until = new Date("2027-01-01T00:00:00.000Z");
    await applyPause(m.client, scope, "sub-1", until);
    const [sql, values] = firstCall(m.clientQuery);
    expect(sql).toContain("SET status = 'paused', paused_until = $4");
    expect(sql).toContain(
      "WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3",
    );
    expect(values).toEqual(["m-1", "s-1", "sub-1", until]);
  });

  it("applyDowngrade binds the target plan with full scope", async () => {
    await applyDowngrade(m.client, scope, "sub-1", "p-1-basic");
    const [sql, values] = firstCall(m.clientQuery);
    expect(sql).toContain("SET plan_id = $4");
    expect(sql).toContain(
      "WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3",
    );
    expect(values).toEqual(["m-1", "s-1", "sub-1", "p-1-basic"]);
  });

  it("applyDiscount binds the percent with full scope", async () => {
    await applyDiscount(m.client, scope, "sub-1", 20);
    const [sql, values] = firstCall(m.clientQuery);
    expect(sql).toContain("SET discount_percent = $4");
    expect(sql).toContain(
      "WHERE merchant_id = $1 AND subscriber_id = $2 AND id = $3",
    );
    expect(values).toEqual(["m-1", "s-1", "sub-1", 20]);
  });

  it("each effect rejects a scope-less call before any query", async () => {
    const bad = { merchantId: "m-1" } as unknown as typeof scope;
    await expect(applyPause(m.client, bad, "sub-1", new Date())).rejects.toThrow();
    await expect(applyDowngrade(m.client, bad, "sub-1", "p-1-basic")).rejects.toThrow();
    await expect(applyDiscount(m.client, bad, "sub-1", 20)).rejects.toThrow();
    expect(m.clientQuery).not.toHaveBeenCalled();
  });
});

describe("readiness probe (health delta)", () => {
  it("checkDatabaseReady issues SELECT 1 and nothing else", async () => {
    await checkDatabaseReady();
    expect(probeQuery).toHaveBeenCalledTimes(1);
    expect(firstCall(probeQuery)).toEqual(["SELECT 1"]);
  });
});
