import { SignJWT } from "jose";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from "../src/middleware/auth";

const { listOrdersMock } = vi.hoisted(() => ({ listOrdersMock: vi.fn() }));

vi.mock("../src/repositories/orders", () => ({ listOrders: listOrdersMock }));

const key = new TextEncoder().encode(process.env.JWT_SECRET);

async function token(
  claims: Record<string, unknown> = { merchantId: "m-1" },
): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(TOKEN_ISSUER)
    .setAudience(TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
}

const validRows = [{ id: "o-1", total_cents: 1200, status: "paid" }];

beforeEach(() => {
  listOrdersMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /v1/orders (orders-api spec)", () => {
  it("returns validated rows scoped to the authenticated merchant", async () => {
    listOrdersMock.mockResolvedValue(validRows);
    const res = await request(createApp())
      .get("/v1/orders?status=paid")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ orders: validRows });
    expect(listOrdersMock).toHaveBeenCalledWith({ merchantId: "m-1" }, "paid");
  });

  it("returns an empty list when the merchant has no matching orders", async () => {
    listOrdersMock.mockResolvedValue([]);
    const res = await request(createApp())
      .get("/v1/orders?status=paid")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ orders: [] });
  });

  it("ignores a client-supplied merchantId (trusted scope only)", async () => {
    listOrdersMock.mockResolvedValue([]);
    const res = await request(createApp())
      .get("/v1/orders?status=paid&merchantId=m-2")
      .set("Authorization", `Bearer ${await token({ merchantId: "m-1" })}`);
    expect(res.status).toBe(200);
    expect(listOrdersMock).toHaveBeenCalledWith({ merchantId: "m-1" }, "paid");
  });

  it("passes subscriberId from the token into the scope", async () => {
    listOrdersMock.mockResolvedValue([]);
    await request(createApp())
      .get("/v1/orders?status=paid")
      .set(
        "Authorization",
        `Bearer ${await token({ merchantId: "m-1", subscriberId: "s-1" })}`,
      );
    expect(listOrdersMock).toHaveBeenCalledWith(
      expect.objectContaining({ merchantId: "m-1", subscriberId: "s-1" }),
      "paid",
    );
  });

  it("rejects an injection payload with 400 before any query", async () => {
    const res = await request(createApp())
      .get(`/v1/orders?status=${encodeURIComponent("' OR '1'='1")}`)
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid status parameter" });
    expect(listOrdersMock).not.toHaveBeenCalled();
  });

  it("rejects a missing status with 400", async () => {
    const res = await request(createApp())
      .get("/v1/orders")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(400);
    expect(listOrdersMock).not.toHaveBeenCalled();
  });

  it("rejects an empty status with 400", async () => {
    const res = await request(createApp())
      .get("/v1/orders?status=")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(400);
    expect(listOrdersMock).not.toHaveBeenCalled();
  });

  it("rejects a repeated status (array) with 400", async () => {
    const res = await request(createApp())
      .get("/v1/orders?status=paid&status=refunded")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(400);
    expect(listOrdersMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown status with 400", async () => {
    const res = await request(createApp())
      .get("/v1/orders?status=shipped")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(400);
    expect(listOrdersMock).not.toHaveBeenCalled();
  });

  it("rejects an unauthenticated request with 401 before any query", async () => {
    const res = await request(createApp()).get("/v1/orders?status=paid");
    expect(res.status).toBe(401);
    expect(listOrdersMock).not.toHaveBeenCalled();
  });

  it("maps a repository rejection to a generic 500 without internals", async () => {
    listOrdersMock.mockRejectedValue(new Error('relation "orders" does not exist'));
    const res = await request(createApp())
      .get("/v1/orders?status=paid")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal error" });
    expect(res.text).not.toContain("relation");
    expect(res.text).not.toContain("orders does not exist");
    // Server-side logging clause pinned (review F3); message-only shape
    // pinned too — reverting to console.error(err) fails this assertion.
    expect(console.error).toHaveBeenCalledWith(
      "orders query failed",
      expect.any(String),
    );
  });

  it("fails closed on a malformed row (wrong type), leaking no data", async () => {
    listOrdersMock.mockResolvedValue([
      { id: "o-1", total_cents: "1200", status: "paid" },
    ]);
    const res = await request(createApp())
      .get("/v1/orders?status=paid")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal error" });
    expect(res.text).not.toContain("o-1");
    expect(console.error).toHaveBeenCalled();
  });
  it("fails closed on a row with an unknown status", async () => {
    listOrdersMock.mockResolvedValue([
      { id: "o-1", total_cents: 1200, status: "shipped" },
    ]);
    const res = await request(createApp())
      .get("/v1/orders?status=paid")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal error" });
  });

  it("fails closed on a row with an empty id", async () => {
    listOrdersMock.mockResolvedValue([
      { id: "", total_cents: 1200, status: "paid" },
    ]);
    const res = await request(createApp())
      .get("/v1/orders?status=paid")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(500);
  });

  it("fails closed on a float total_cents (integer clause, review T6)", async () => {
    listOrdersMock.mockResolvedValue([
      { id: "o-1", total_cents: 12.5, status: "paid" },
    ]);
    const res = await request(createApp())
      .get("/v1/orders?status=paid")
      .set("Authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal error" });
    expect(res.text).not.toContain("12.5");
  });
});
