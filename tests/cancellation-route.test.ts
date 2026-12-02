import { SignJWT } from "jose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { AppError } from "../src/errors";
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from "../src/middleware/auth";

const mocks = vi.hoisted(() => ({
  startCancellation: vi.fn(),
  getEligibleOffers: vi.fn(),
  acceptOffer: vi.fn(),
  confirmCancellation: vi.fn(),
}));

vi.mock("../src/services/cancellation", () => mocks);

const key = new TextEncoder().encode(process.env.JWT_SECRET);

async function token(claims: Record<string, unknown>): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(TOKEN_ISSUER)
    .setAudience(TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
}

const subscriberToken = () => token({ merchantId: "m-1", subscriberId: "s-1" });
const merchantToken = () => token({ merchantId: "m-1" });

const attemptDto = { id: "a-1", status: "started" };
const scope = { merchantId: "m-1", subscriberId: "s-1" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.startCancellation.mockResolvedValue({ attempt: attemptDto, subscription: {} });
  mocks.getEligibleOffers.mockResolvedValue([{ id: "o-disc", type: "discount" }]);
  mocks.acceptOffer.mockResolvedValue({ replayed: false, attempt: attemptDto, outcome: {} });
  mocks.confirmCancellation.mockResolvedValue({ attempt: attemptDto, subscription: {} });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("cancellation routes — auth context", () => {
  it("401 without a token on every endpoint", async () => {
    const app = createApp();
    const calls = [
      () => request(app).post("/v1/subscriptions/sub-1/cancellation"),
      () => request(app).get("/v1/cancellation-attempts/a-1/offers"),
      () => request(app).post("/v1/cancellation-attempts/a-1/accept"),
      () => request(app).post("/v1/cancellation-attempts/a-1/confirm"),
      () => request(app).get("/v1/subscriptions/sub-1"),
    ];
    for (const call of calls) {
      const res = await call();
      expect(res.status).toBe(401);
    }
    expect(mocks.startCancellation).not.toHaveBeenCalled();
  });

  it("403 with a merchant-only token (subscriber context required)", async () => {
    const res = await request(createApp())
      .post("/v1/subscriptions/sub-1/cancellation")
      .set("Authorization", `Bearer ${await merchantToken()}`);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "subscriber context required" });
    expect(mocks.startCancellation).not.toHaveBeenCalled();
  });

  // Ship test-F3: the guard is mounted on both routers, but only start had a
  // test. Every subscriber-scoped endpoint must reject a merchant-only token.
  it("403 with a merchant-only token on offers, accept, confirm and the read", async () => {
    const app = createApp();
    const token = await merchantToken();
    const calls = [
      () => request(app).get("/v1/cancellation-attempts/a-1/offers"),
      () =>
        request(app)
          .post("/v1/cancellation-attempts/a-1/accept")
          .set("Idempotency-Key", "key-1")
          .send({ offerId: "o-disc" }),
      () => request(app).post("/v1/cancellation-attempts/a-1/confirm"),
      () => request(app).get("/v1/subscriptions/sub-1"),
    ];
    for (const call of calls) {
      const res = await call().set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "subscriber context required" });
    }
    expect(mocks.getEligibleOffers).not.toHaveBeenCalled();
    expect(mocks.acceptOffer).not.toHaveBeenCalled();
    expect(mocks.confirmCancellation).not.toHaveBeenCalled();
  });
});

describe("POST start", () => {
  it("200 with attempt + subscription, scope from claims", async () => {
    const res = await request(createApp())
      .post("/v1/subscriptions/sub-1/cancellation")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.attempt).toEqual(attemptDto);
    expect(mocks.startCancellation).toHaveBeenCalledWith(scope, "sub-1");
  });

  it("maps AppError 409 to a generic conflict", async () => {
    mocks.startCancellation.mockRejectedValue(new AppError(409, "conflict"));
    const res = await request(createApp())
      .post("/v1/subscriptions/sub-1/cancellation")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "conflict" });
  });

  it("unknown errors become generic 500 without internals", async () => {
    mocks.startCancellation.mockRejectedValue(new Error("driver detail leak"));
    const res = await request(createApp())
      .post("/v1/subscriptions/sub-1/cancellation")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal error" });
    expect(res.text).not.toContain("driver detail");
  });
});

describe("GET offers", () => {
  it("200 with the eligible offer list", async () => {
    const res = await request(createApp())
      .get("/v1/cancellation-attempts/a-1/offers")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.offers).toEqual([{ id: "o-disc", type: "discount" }]);
    expect(mocks.getEligibleOffers).toHaveBeenCalledWith(scope, "a-1");
  });
});

describe("POST accept", () => {
  it("400 without Idempotency-Key, service never called", async () => {
    const res = await request(createApp())
      .post("/v1/cancellation-attempts/a-1/accept")
      .set("Authorization", `Bearer ${await subscriberToken()}`)
      .send({ offerId: "o-disc" });
    expect(res.status).toBe(400);
    expect(mocks.acceptOffer).not.toHaveBeenCalled();
  });

  it("400 without offerId in the body", async () => {
    const res = await request(createApp())
      .post("/v1/cancellation-attempts/a-1/accept")
      .set("Authorization", `Bearer ${await subscriberToken()}`)
      .set("Idempotency-Key", "key-1")
      .send({});
    expect(res.status).toBe(400);
  });

  it("400 with an over-long key", async () => {
    const res = await request(createApp())
      .post("/v1/cancellation-attempts/a-1/accept")
      .set("Authorization", `Bearer ${await subscriberToken()}`)
      .set("Idempotency-Key", "x".repeat(129))
      .send({ offerId: "o-disc" });
    expect(res.status).toBe(400);
  });

  it("200 passes key + offerId + scope to the service", async () => {
    const res = await request(createApp())
      .post("/v1/cancellation-attempts/a-1/accept")
      .set("Authorization", `Bearer ${await subscriberToken()}`)
      .set("Idempotency-Key", "key-1")
      .send({ offerId: "o-disc" });
    expect(res.status).toBe(200);
    expect(mocks.acceptOffer).toHaveBeenCalledWith(scope, "a-1", "o-disc", "key-1");
  });

  it("replay result passes through with 200", async () => {
    mocks.acceptOffer.mockResolvedValue({ replayed: true, attempt: attemptDto, outcome: { percent: 20 } });
    const res = await request(createApp())
      .post("/v1/cancellation-attempts/a-1/accept")
      .set("Authorization", `Bearer ${await subscriberToken()}`)
      .set("Idempotency-Key", "key-1")
      .send({ offerId: "o-disc" });
    expect(res.status).toBe(200);
    expect(res.body.replayed).toBe(true);
  });

  it("409 from the invariant maps to generic conflict", async () => {
    mocks.acceptOffer.mockRejectedValue(new AppError(409, "conflict"));
    const res = await request(createApp())
      .post("/v1/cancellation-attempts/a-1/accept")
      .set("Authorization", `Bearer ${await subscriberToken()}`)
      .set("Idempotency-Key", "key-2")
      .send({ offerId: "o-disc" });
    expect(res.status).toBe(409);
  });
});

describe("POST confirm", () => {
  it("200 with the final state", async () => {
    const res = await request(createApp())
      .post("/v1/cancellation-attempts/a-1/confirm")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(200);
    expect(mocks.confirmCancellation).toHaveBeenCalledWith(scope, "a-1");
  });
});
