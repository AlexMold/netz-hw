import { SignJWT } from "jose";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from "../src/middleware/auth";

const mocks = vi.hoisted(() => ({
  checkDatabaseReady: vi.fn(),
  getSubscription: vi.fn(),
}));

vi.mock("../src/repositories/health", () => ({
  checkDatabaseReady: mocks.checkDatabaseReady,
}));
// The subscriptions read rethrows non-AppError failures, which is the
// reachable path into the app error handler's 500 log branch.
vi.mock("../src/repositories/subscriptions", () => ({
  getSubscription: mocks.getSubscription,
}));

const key = new TextEncoder().encode(process.env.JWT_SECRET);

function subscriberToken(): Promise<string> {
  return new SignJWT({ merchantId: "m-1", subscriberId: "s-1" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(TOKEN_ISSUER)
    .setAudience(TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.checkDatabaseReady.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// Regression guard for review C4 (task 3): without the fail-closed error
// middleware Express answers malformed JSON with an HTML page carrying a
// stack trace and filesystem paths.
describe("app error handling", () => {
  it("serves an auth-free liveness probe (health spec, review F1)", async () => {
    const res = await request(createApp()).get("/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("rejects malformed JSON with a generic 400 and no internals", async () => {
    const res = await request(createApp())
      .post("/v1/orders")
      .set("Content-Type", "application/json")
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body).toEqual({ error: "invalid JSON body" });
  });

  it("rejects an oversized body with a generic 413 (review T1 cycle 2)", async () => {
    const res = await request(createApp())
      .post("/v1/orders")
      .set("Content-Type", "application/json")
      .send("x".repeat(200 * 1024));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: "payload too large" });
  });

  it("rejects an unsupported charset with a generic 415 (review O1)", async () => {
    const res = await request(createApp())
      .post("/v1/orders")
      .set("Content-Type", "application/json; charset=iso-8859-1")
      .send('{"a":1}');

    expect(res.status).toBe(415);
    expect(res.body).toEqual({ error: "unsupported media type" });
  });

  it("maps a bad content-encoding to a generic 400 (review R2)", async () => {
    const res = await request(createApp())
      .post("/v1/orders")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "gzip")
      .send("not-gzip-data");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid request body" });
  });

  it("rejects an unknown content-encoding with a generic 415 (review R2)", async () => {
    const res = await request(createApp())
      .post("/v1/orders")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "foo")
      .send('{"a":1}');

    expect(res.status).toBe(415);
    expect(res.body).toEqual({ error: "unsupported content encoding" });
  });
});

describe("GET /readyz (health delta, D027)", () => {
  it("answers 200 ready without auth when the database answers the probe", async () => {
    const res = await request(createApp()).get("/readyz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ready" });
    expect(mocks.checkDatabaseReady).toHaveBeenCalledTimes(1);
  });

  it("answers 503 unavailable with no internals when the probe fails", async () => {
    mocks.checkDatabaseReady.mockRejectedValue(
      new Error("connect ECONNREFUSED 127.0.0.1:5432"),
    );
    const res = await request(createApp()).get("/readyz");
    expect(res.status).toBe(503);
    // Exact body: no driver message, no stack, no host detail.
    expect(res.body).toEqual({ status: "unavailable" });
    expect(JSON.stringify(res.body)).not.toContain("ECONNREFUSED");
  });

  it("leaves liveness untouched: /healthz never probes the database", async () => {
    const res = await request(createApp()).get("/healthz");
    expect(res.status).toBe(200);
    expect(mocks.checkDatabaseReady).not.toHaveBeenCalled();
  });
});

describe("app-handler log shape (task 16 carry)", () => {
  it("logs exactly one message string for a 500 — no object, no body", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    // A driver-style message: the handler must pass the message only, never
    // the error object (whose detail/query fields can carry row values).
    mocks.getSubscription.mockRejectedValue(
      new Error("relation \"subscriptions\" does not exist"),
    );

    const res = await request(createApp())
      .get("/v1/subscriptions/sub-1")
      .set("Authorization", `Bearer ${await subscriberToken()}`);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal error" });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual([
      'relation "subscriptions" does not exist',
    ]);
  });
});

// Ship test-F3: the subscription read delta (owned 200 / foreign 404) and the
// malformed-row 500 branch had no route test.
describe("GET /v1/subscriptions/:id (subscriptions delta)", () => {
  const subRow = {
    id: "sub-1",
    merchant_id: "m-1",
    subscriber_id: "s-1",
    plan_id: "p-1-pro",
    status: "active",
    current_period_start: new Date("2026-11-01T00:00:00.000Z"),
    current_period_end: new Date("2026-12-01T00:00:00.000Z"),
    paused_until: null,
    discount_percent: 0,
    created_at: new Date("2026-10-23T00:00:00.000Z"),
  };

  it("200 with the validated subscription for the owning token", async () => {
    mocks.getSubscription.mockResolvedValue(subRow);
    const res = await request(createApp())
      .get("/v1/subscriptions/sub-1")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.subscription).toMatchObject({
      id: "sub-1",
      plan_id: "p-1-pro",
      status: "active",
      discount_percent: 0,
      paused_until: null,
    });
    expect(mocks.getSubscription).toHaveBeenCalledWith(
      expect.anything(),
      { merchantId: "m-1", subscriberId: "s-1" },
      "sub-1",
    );
  });

  it("404 with a generic body when the row is not owned (no existence leak)", async () => {
    mocks.getSubscription.mockResolvedValue(null);
    const res = await request(createApp())
      .get("/v1/subscriptions/sub-1")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not found" });
  });

  it("500 without internals when the row fails the response schema", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getSubscription.mockResolvedValue({
      ...subRow,
      discount_percent: "twenty",
    });
    const res = await request(createApp())
      .get("/v1/subscriptions/sub-1")
      .set("Authorization", `Bearer ${await subscriberToken()}`);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal error" });
    expect(res.text).not.toContain("twenty");
    // Logs carry codes/paths only, never row values (D004/S4).
    expect(JSON.stringify(spy.mock.calls)).not.toContain("twenty");
  });
});
