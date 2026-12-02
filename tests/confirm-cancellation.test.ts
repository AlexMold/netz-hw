import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAttempt: vi.fn(),
  confirmAttempt: vi.fn(),
  cancelSubscription: vi.fn(),
  getSubscription: vi.fn(),
  clientQuery: vi.fn(),
  connect: vi.fn(),
  release: vi.fn(),
}));

vi.mock("../src/db", () => ({ pool: { connect: mocks.connect } }));
vi.mock("../src/repositories/attempts", () => ({
  getAttempt: mocks.getAttempt,
  confirmAttempt: mocks.confirmAttempt,
}));
vi.mock("../src/repositories/subscriptions", () => ({
  cancelSubscription: mocks.cancelSubscription,
  getSubscription: mocks.getSubscription,
}));

import { confirmCancellation } from "../src/services/cancellation";

const scope = { merchantId: "m-1", subscriberId: "s-1" };

const startedAttempt = {
  id: "a-1",
  merchant_id: "m-1",
  subscriber_id: "s-1",
  subscription_id: "sub-1",
  idempotency_key: null,
  status: "started",
  accepted_offer_id: null,
  outcome: null,
  created_at: new Date(),
  completed_at: null,
};

const confirmedAttempt = {
  ...startedAttempt,
  status: "confirmed",
  completed_at: new Date(),
};

const cancelledSub = { id: "sub-1", status: "cancelled" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connect.mockResolvedValue({ query: mocks.clientQuery, release: mocks.release });
  mocks.clientQuery.mockResolvedValue({ rows: [] });
  mocks.getAttempt.mockResolvedValue(startedAttempt);
  mocks.confirmAttempt.mockResolvedValue(confirmedAttempt);
  mocks.getSubscription.mockResolvedValue(cancelledSub);
});

describe("confirmCancellation", () => {
  it("404 for a foreign attempt", async () => {
    mocks.getAttempt.mockResolvedValue(null);
    await expect(confirmCancellation(scope, "a-x")).rejects.toMatchObject({ status: 404 });
  });

  it("confirms from started: attempt confirmed + subscription cancelled in one transaction", async () => {
    const result = await confirmCancellation(scope, "a-1");
    expect(mocks.confirmAttempt).toHaveBeenCalledTimes(1);
    expect(mocks.cancelSubscription).toHaveBeenCalledTimes(1);
    expect(result.attempt).toMatchObject({ status: "confirmed" });
    const statements = mocks.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements[0]).toBe("BEGIN");
    expect(statements.at(-1)).toBe("COMMIT");
  });

  it("confirms from offer_accepted (subscriber changed mind after a save)", async () => {
    mocks.getAttempt.mockResolvedValue({ ...startedAttempt, status: "offer_accepted" });
    const result = await confirmCancellation(scope, "a-1");
    expect(result.attempt).toMatchObject({ status: "confirmed" });
    expect(mocks.cancelSubscription).toHaveBeenCalledTimes(1);
  });

  it("repeat confirm is idempotent: replays final state, no transaction", async () => {
    mocks.getAttempt.mockResolvedValue(confirmedAttempt);
    const result = await confirmCancellation(scope, "a-1");
    expect(result.attempt).toMatchObject({ status: "confirmed" });
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
  });

  it("abandoned attempt -> 409", async () => {
    mocks.getAttempt.mockResolvedValue({ ...startedAttempt, status: "abandoned" });
    await expect(confirmCancellation(scope, "a-1")).rejects.toMatchObject({ status: 409 });
  });

  it("race: confirmAttempt null + fresh confirmed -> replay", async () => {
    mocks.confirmAttempt.mockResolvedValue(null);
    mocks.getAttempt
      .mockResolvedValueOnce(startedAttempt) // pre-read
      .mockResolvedValueOnce(confirmedAttempt); // in-transaction re-read
    const result = await confirmCancellation(scope, "a-1");
    expect(result.attempt).toMatchObject({ status: "confirmed" });
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
  });

  it("race: confirmAttempt null + fresh abandoned -> 409", async () => {
    mocks.confirmAttempt.mockResolvedValue(null);
    mocks.getAttempt
      .mockResolvedValueOnce(startedAttempt)
      .mockResolvedValueOnce({ ...startedAttempt, status: "abandoned" });
    await expect(confirmCancellation(scope, "a-1")).rejects.toMatchObject({ status: 409 });
    const statements = mocks.clientQuery.mock.calls.map((c) => c[0]);
    expect(statements).toContain("ROLLBACK");
  });
});
