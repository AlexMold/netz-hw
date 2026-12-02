import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAttemptByKey: vi.fn(),
  getAttempt: vi.fn(),
  lockSubscription: vi.fn(),
  listActiveOffers: vi.fn(),
  listPlans: vi.fn(),
  listAcceptedOutcomes: vi.fn(),
  setAcceptance: vi.fn(),
  applyPause: vi.fn(),
  applyDowngrade: vi.fn(),
  applyDiscount: vi.fn(),
  clientQuery: vi.fn(),
  connect: vi.fn(),
  release: vi.fn(),
}));

vi.mock("../src/db", () => ({ pool: { connect: mocks.connect } }));
vi.mock("../src/repositories/attempts", () => ({
  getAttemptByKey: mocks.getAttemptByKey,
  getAttempt: mocks.getAttempt,
  listAcceptedOutcomes: mocks.listAcceptedOutcomes,
  setAcceptance: mocks.setAcceptance,
}));
vi.mock("../src/repositories/subscriptions", () => ({
  lockSubscription: mocks.lockSubscription,
  applyPause: mocks.applyPause,
  applyDowngrade: mocks.applyDowngrade,
  applyDiscount: mocks.applyDiscount,
}));
vi.mock("../src/repositories/offers", () => ({
  listActiveOffers: mocks.listActiveOffers,
  listPlans: mocks.listPlans,
}));

import { acceptOffer } from "../src/services/cancellation";

const scope = { merchantId: "m-1", subscriberId: "s-1" };
const NOW = Date.now();
const DAY = 24 * 3600 * 1000;

const subRow = {
  id: "sub-1",
  merchant_id: "m-1",
  subscriber_id: "s-1",
  plan_id: "p-1-pro",
  status: "active",
  current_period_start: new Date(NOW - 10 * DAY),
  current_period_end: new Date(NOW + 20 * DAY),
  paused_until: null,
  discount_percent: 0,
  created_at: new Date(NOW - 40 * DAY),
};

const startedAttempt = {
  id: "a-1",
  merchant_id: "m-1",
  subscriber_id: "s-1",
  subscription_id: "sub-1",
  idempotency_key: null,
  status: "started",
  accepted_offer_id: null,
  outcome: null,
  created_at: new Date(NOW),
  completed_at: null,
};

const acceptedOutcome = {
  type: "discount",
  acceptedAt: new Date(NOW).toISOString(),
  percent: 20,
  cycles: 1,
};

const acceptedAttempt = {
  ...startedAttempt,
  idempotency_key: "key-1",
  status: "offer_accepted",
  accepted_offer_id: "o-disc",
  outcome: acceptedOutcome,
};

const offerRows = [
  { id: "o-pause", merchant_id: "m-1", type: "pause", params: { days: 30 }, is_active: true, priority: 1 },
  { id: "o-down", merchant_id: "m-1", type: "downgrade", params: { target_plan_id: "p-1-basic" }, is_active: true, priority: 2 },
  { id: "o-disc", merchant_id: "m-1", type: "discount", params: { percent: 20, cycles: 1 }, is_active: true, priority: 3 },
];

const planRows = [
  { id: "p-1-pro", price_cents: 5000, is_active: true },
  { id: "p-1-basic", price_cents: 2500, is_active: true },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connect.mockResolvedValue({ query: mocks.clientQuery, release: mocks.release });
  mocks.clientQuery.mockResolvedValue({ rows: [] });
  mocks.getAttemptByKey.mockResolvedValue(null);
  mocks.getAttempt.mockResolvedValue(startedAttempt);
  mocks.lockSubscription.mockResolvedValue(subRow);
  mocks.listActiveOffers.mockResolvedValue(offerRows);
  mocks.listPlans.mockResolvedValue(planRows);
  mocks.listAcceptedOutcomes.mockResolvedValue([]);
  mocks.setAcceptance.mockResolvedValue(acceptedAttempt);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("acceptOffer — idempotency layer 1 (key slot)", () => {
  it("rejects a missing/empty/over-long key with 400 before any transaction", async () => {
    await expect(acceptOffer(scope, "a-1", "o-disc", "")).rejects.toMatchObject({ status: 400 });
    await expect(acceptOffer(scope, "a-1", "o-disc", "x".repeat(129))).rejects.toMatchObject({ status: 400 });
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("same-key retry replays the stored outcome without a transaction", async () => {
    mocks.getAttemptByKey.mockResolvedValue(acceptedAttempt);
    const result = await acceptOffer(scope, "a-1", "o-disc", "key-1");
    expect(result.replayed).toBe(true);
    expect(result.outcome).toEqual(acceptedOutcome);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });

  it("concurrent same-key race: unique violation (23505) becomes a replay", async () => {
    mocks.setAcceptance.mockRejectedValue({ code: "23505" });
    mocks.getAttemptByKey
      .mockResolvedValueOnce(null) // pre-check misses (race)
      .mockResolvedValueOnce(acceptedAttempt); // winner found after rollback
    const result = await acceptOffer(scope, "a-1", "o-disc", "key-1");
    expect(result.replayed).toBe(true);
    const statements = mocks.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements).toContain("ROLLBACK");
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });

  // Ship test-F2: the live race does NOT raise 23505 — the loser waits on the
  // subscription lock, and the winner's committed key must replay from the
  // post-lock re-read, not fail the cooldown re-check with 409.
  it("concurrent same-key winner committed while we waited: post-lock re-read replays 200", async () => {
    mocks.getAttempt
      .mockResolvedValueOnce(startedAttempt) // pre-lock snapshot
      .mockResolvedValueOnce(acceptedAttempt); // fresh row after the lock
    const result = await acceptOffer(scope, "a-1", "o-disc", "key-1");
    expect(result.replayed).toBe(true);
    expect(result.outcome).toEqual(acceptedOutcome);
    expect(mocks.setAcceptance).not.toHaveBeenCalled();
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
    const statements = mocks.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements).toEqual(["BEGIN", "COMMIT"]);
  });

  it("post-lock re-read shows a DIFFERENT key on an applied attempt: 409, no effect", async () => {
    mocks.getAttempt
      .mockResolvedValueOnce(startedAttempt)
      .mockResolvedValueOnce({ ...acceptedAttempt, idempotency_key: "key-other" });
    await expect(
      acceptOffer(scope, "a-1", "o-disc", "key-1"),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });

  // Security recheck observation: a winner can commit between the cheap key
  // lookup and the pre-lock read. The pre-lock snapshot must not decide 409.
  it("winner committed BEFORE the lock: the same key still replays 200, not 409", async () => {
    mocks.getAttemptByKey.mockResolvedValue(null); // cheap lookup missed
    mocks.getAttempt.mockResolvedValue(acceptedAttempt); // pre-lock AND post-lock
    const result = await acceptOffer(scope, "a-1", "o-disc", "key-1");
    expect(result.replayed).toBe(true);
    expect(result.outcome).toEqual(acceptedOutcome);
    expect(mocks.setAcceptance).not.toHaveBeenCalled();
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });

  it("replay path rejects a path id that is not the key's attempt (ship security-F4)", async () => {
    mocks.getAttemptByKey.mockResolvedValue(acceptedAttempt); // attempt a-1
    await expect(
      acceptOffer(scope, "a-2", "o-disc", "key-1"),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("23505 with no winner visible in this scope is a 409, not a 500 (ship security-F2)", async () => {
    mocks.setAcceptance.mockRejectedValue({ code: "23505" });
    mocks.getAttemptByKey.mockResolvedValue(null); // another subscriber owns the key
    await expect(
      acceptOffer(scope, "a-1", "o-disc", "key-1"),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });

  it("23505 winner on ANOTHER attempt is a 409, not a replay (ship code-F2)", async () => {
    mocks.setAcceptance.mockRejectedValue({ code: "23505" });
    mocks.getAttemptByKey
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...acceptedAttempt, id: "a-2" });
    await expect(
      acceptOffer(scope, "a-1", "o-disc", "key-1"),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });
});

describe("acceptOffer — first accept applies exactly once", () => {
  it("discount: claims the slot, applies 20%, commits", async () => {
    const result = await acceptOffer(scope, "a-1", "o-disc", "key-1");
    expect(result.replayed).toBe(false);
    expect(mocks.setAcceptance).toHaveBeenCalledTimes(1);
    const args = mocks.setAcceptance.mock.calls[0] ?? [];
    expect(args[3]).toBe("key-1");
    expect(args[4]).toBe("o-disc");
    expect(args[5] ?? {}).toMatchObject({ type: "discount", percent: 20 });
    expect(mocks.applyDiscount).toHaveBeenCalledTimes(1);
    expect(mocks.applyDiscount.mock.calls[0]?.[3]).toBe(20);
    const statements = mocks.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements[0]).toBe("BEGIN");
    expect(statements.at(-1)).toBe("COMMIT");
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });

  it("pause: applies paused_until ~30 days ahead", async () => {
    mocks.setAcceptance.mockResolvedValue({ ...acceptedAttempt, accepted_offer_id: "o-pause" });
    await acceptOffer(scope, "a-1", "o-pause", "key-1");
    expect(mocks.applyPause).toHaveBeenCalledTimes(1);
    const until = mocks.applyPause.mock.calls[0]?.[3] as Date;
    const deltaDays = (until.getTime() - Date.now()) / DAY;
    expect(deltaDays).toBeGreaterThan(29.9);
    expect(deltaDays).toBeLessThan(30.1);
  });

  it("downgrade: applies the target plan", async () => {
    mocks.setAcceptance.mockResolvedValue({ ...acceptedAttempt, accepted_offer_id: "o-down" });
    await acceptOffer(scope, "a-1", "o-down", "key-1");
    expect(mocks.applyDowngrade.mock.calls[0]?.[3]).toBe("p-1-basic");
  });

  it("lock happens before the claim, claim before the effect", async () => {
    await acceptOffer(scope, "a-1", "o-disc", "key-1");
    const lockOrder = mocks.lockSubscription.mock.invocationCallOrder[0] ?? 0;
    const claimOrder = mocks.setAcceptance.mock.invocationCallOrder[0] ?? 0;
    const effectOrder = mocks.applyDiscount.mock.invocationCallOrder[0] ?? 0;
    expect(lockOrder).toBeLessThan(claimOrder);
    expect(claimOrder).toBeLessThan(effectOrder);
  });
});

describe("acceptOffer — invariant layer 2 (different key / stale state)", () => {
  it("different key on an already-accepted attempt -> 409, no effect", async () => {
    mocks.getAttempt.mockResolvedValue(acceptedAttempt);
    await expect(acceptOffer(scope, "a-1", "o-disc", "key-2")).rejects.toMatchObject({ status: 409 });
    expect(mocks.setAcceptance).not.toHaveBeenCalled();
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });

  it("discount already active on the locked row -> 409 (no stacking)", async () => {
    mocks.lockSubscription.mockResolvedValue({ ...subRow, discount_percent: 20 });
    await expect(acceptOffer(scope, "a-1", "o-disc", "key-2")).rejects.toMatchObject({ status: 409 });
    expect(mocks.setAcceptance).not.toHaveBeenCalled();
  });

  it("paused subscription (post-lock state) -> 409", async () => {
    mocks.lockSubscription.mockResolvedValue({ ...subRow, status: "paused" });
    await expect(acceptOffer(scope, "a-1", "o-pause", "key-2")).rejects.toMatchObject({ status: 409 });
  });

  it("cooldown: recently accepted type is ineligible -> 409", async () => {
    mocks.listAcceptedOutcomes.mockResolvedValue([
      { outcome: { type: "discount", acceptedAt: new Date(NOW - 10 * DAY).toISOString() } },
    ]);
    await expect(acceptOffer(scope, "a-1", "o-disc", "key-2")).rejects.toMatchObject({ status: 409 });
  });

  it("unknown or ineligible offerId -> 409", async () => {
    await expect(acceptOffer(scope, "a-1", "o-nope", "key-1")).rejects.toMatchObject({ status: 409 });
  });

  it("claim returns null (attempt already keyed) -> 409", async () => {
    mocks.setAcceptance.mockResolvedValue(null);
    await expect(acceptOffer(scope, "a-1", "o-disc", "key-2")).rejects.toMatchObject({ status: 409 });
    expect(mocks.applyDiscount).not.toHaveBeenCalled();
  });

  it("confirmed/abandoned attempts -> 409", async () => {
    for (const status of ["confirmed", "abandoned"]) {
      mocks.getAttempt.mockResolvedValue({ ...startedAttempt, status });
      await expect(acceptOffer(scope, "a-1", "o-disc", "key-1")).rejects.toMatchObject({ status: 409 });
    }
  });

  it("foreign attempt -> 404", async () => {
    mocks.getAttempt.mockResolvedValue(null);
    await expect(acceptOffer(scope, "a-x", "o-disc", "key-1")).rejects.toMatchObject({ status: 404 });
  });
});
