import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  getOpenAttempt: vi.fn(),
  createAttempt: vi.fn(),
  getAttempt: vi.fn(),
  listAcceptedOutcomes: vi.fn(),
  listActiveOffers: vi.fn(),
  listPlans: vi.fn(),
}));

vi.mock("../src/db", () => ({ pool: {} }));
vi.mock("../src/repositories/subscriptions", () => ({
  getSubscription: mocks.getSubscription,
}));
vi.mock("../src/repositories/attempts", () => ({
  getOpenAttempt: mocks.getOpenAttempt,
  createAttempt: mocks.createAttempt,
  getAttempt: mocks.getAttempt,
  listAcceptedOutcomes: mocks.listAcceptedOutcomes,
}));
vi.mock("../src/repositories/offers", () => ({
  listActiveOffers: mocks.listActiveOffers,
  listPlans: mocks.listPlans,
}));

import {
  getEligibleOffers,
  startCancellation,
} from "../src/services/cancellation";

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

const attemptRow = {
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
  mocks.getSubscription.mockResolvedValue(subRow);
  mocks.getOpenAttempt.mockResolvedValue(null);
  mocks.createAttempt.mockResolvedValue(attemptRow);
  mocks.getAttempt.mockResolvedValue(attemptRow);
  mocks.listAcceptedOutcomes.mockResolvedValue([]);
  mocks.listActiveOffers.mockResolvedValue(offerRows);
  mocks.listPlans.mockResolvedValue(planRows);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("startCancellation", () => {
  it("404 when the subscription is not owned", async () => {
    mocks.getSubscription.mockResolvedValue(null);
    await expect(startCancellation(scope, "sub-x")).rejects.toMatchObject({ status: 404 });
  });

  it("409 when the subscription is not active", async () => {
    mocks.getSubscription.mockResolvedValue({ ...subRow, status: "paused" });
    await expect(startCancellation(scope, "sub-1")).rejects.toMatchObject({ status: 409 });
  });

  it("creates a started attempt when none is open", async () => {
    const result = await startCancellation(scope, "sub-1");
    expect(mocks.createAttempt).toHaveBeenCalledTimes(1);
    expect(result.attempt).toMatchObject({ id: "a-1", status: "started" });
    expect(result.subscription).toEqual(subRow);
  });

  it("repeat start returns the existing open attempt, no duplicate", async () => {
    mocks.getOpenAttempt.mockResolvedValue(attemptRow);
    const result = await startCancellation(scope, "sub-1");
    expect(mocks.createAttempt).not.toHaveBeenCalled();
    expect(result.attempt).toMatchObject({ id: "a-1" });
  });
});

describe("getEligibleOffers", () => {
  it("404 for a foreign attempt", async () => {
    mocks.getAttempt.mockResolvedValue(null);
    await expect(getEligibleOffers(scope, "a-x")).rejects.toMatchObject({ status: 404 });
  });

  it("409 for a closed attempt", async () => {
    mocks.getAttempt.mockResolvedValue({ ...attemptRow, status: "confirmed" });
    await expect(getEligibleOffers(scope, "a-1")).rejects.toMatchObject({ status: 409 });
  });

  it("returns the eligible catalog, priority-ordered", async () => {
    const result = await getEligibleOffers(scope, "a-1");
    expect(result.map((o) => o.id)).toEqual(["o-pause", "o-down", "o-disc"]);
  });

  it("cooldown history filters the recently accepted type", async () => {
    mocks.listAcceptedOutcomes.mockResolvedValue([
      { outcome: { type: "discount", acceptedAt: new Date(NOW - 10 * DAY).toISOString() } },
    ]);
    const result = await getEligibleOffers(scope, "a-1");
    expect(result.map((o) => o.type)).not.toContain("discount");
  });

  it("fails closed on a malformed subscription row", async () => {
    mocks.getSubscription.mockResolvedValue({ ...subRow, status: "bogus" });
    await expect(getEligibleOffers(scope, "a-1")).rejects.toThrow("malformed");
  });
});
