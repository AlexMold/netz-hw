import express, { type Request, type Response } from "express";
import { SignJWT } from "jose";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { getAuth, requireAuth, TOKEN_AUDIENCE, TOKEN_ISSUER } from "../src/middleware/auth";

const key = new TextEncoder().encode(process.env.JWT_SECRET);

async function mint(
  claims: Record<string, unknown>,
  opts?: {
    expired?: boolean;
    wrongSecret?: boolean;
    noExp?: boolean;
    noIss?: boolean;
    wrongAud?: boolean;
    noIat?: boolean;
    longLife?: boolean;
    futureIatSeconds?: number;
  },
): Promise<string> {
  let jwt = new SignJWT(claims).setProtectedHeader({ alg: "HS256" });
  if (!opts?.noIat) {
    jwt = opts?.futureIatSeconds
      ? jwt.setIssuedAt(Math.floor(Date.now() / 1000) + opts.futureIatSeconds)
      : jwt.setIssuedAt();
  }
  if (!opts?.noIss) jwt = jwt.setIssuer(TOKEN_ISSUER);
  jwt = opts?.wrongAud
    ? jwt.setAudience("someone-else")
    : jwt.setAudience(TOKEN_AUDIENCE);
  if (!opts?.noExp) {
    jwt = opts?.expired
      ? jwt.setExpirationTime("-1s")
      : opts?.longLife
        ? jwt.setExpirationTime("25h")
        : jwt.setExpirationTime("1h");
  }
  const signingKey = opts?.wrongSecret
    ? new TextEncoder().encode("a-different-secret-32-chars-long!!")
    : key;
  return jwt.sign(signingKey);
}

// The spy proves "the handler never runs" on rejection (review F1): a
// middleware that calls next() after sending 401 would fail these tests.
function probeApp() {
  const handler = vi.fn((req: Request, res: Response) => {
    res.json(getAuth(req));
  });
  const app = express();
  app.get("/probe", requireAuth, handler);
  return { app, handler };
}

async function expectRejected(header?: string): Promise<void> {
  const { app, handler } = probeApp();
  const req = request(app).get("/probe");
  if (header !== undefined) req.set("Authorization", header);
  const res = await req;
  expect(res.status).toBe(401);
  // Generic body on EVERY rejection branch (review F3).
  expect(res.body).toEqual({ error: "unauthorized" });
  expect(handler).not.toHaveBeenCalled();
}

describe("requireAuth (D001, tenant-auth spec)", () => {
  it("accepts a valid merchant-scoped token and exposes req.auth", async () => {
    const token = await mint({ merchantId: "m-1" });
    const { app, handler } = probeApp();
    const res = await request(app)
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1" });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("passes subscriberId through when present (Part 2 headroom)", async () => {
    const token = await mint({ merchantId: "m-1", subscriberId: "s-1" });
    const res = await request(probeApp().app)
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1", subscriberId: "s-1" });
  });

  it("trims a padded merchantId claim (positive trim case)", async () => {
    const token = await mint({ merchantId: " m-1 " });
    const res = await request(probeApp().app)
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1" });
  });

  it("accepts a case-insensitive Bearer scheme (RFC 7235)", async () => {
    const token = await mint({ merchantId: "m-1" });
    const res = await request(probeApp().app)
      .get("/probe")
      .set("Authorization", `bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it("drops a non-string subscriberId claim", async () => {
    const token = await mint({ merchantId: "m-1", subscriberId: 42 });
    const res = await request(probeApp().app)
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1" });
  });

  it("rejects a missing Authorization header", async () => {
    await expectRejected();
  });

  it("rejects a non-Bearer scheme", async () => {
    await expectRejected(`Basic ${await mint({ merchantId: "m-1" })}`);
  });

  it("rejects a garbage token", async () => {
    await expectRejected("Bearer not-a-jwt");
  });

  it("rejects a token signed with the wrong secret", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1" }, { wrongSecret: true })}`,
    );
  });

  it("rejects an expired token", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1" }, { expired: true })}`,
    );
  });

  it("rejects HS512 signed with the SAME secret (algorithms pin, review F2)", async () => {
    const token = await new SignJWT({ merchantId: "m-1" })
      .setProtectedHeader({ alg: "HS512" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);
    await expectRejected(`Bearer ${token}`);
  });

  it("rejects a token without the merchantId claim", async () => {
    await expectRejected(`Bearer ${await mint({ subscriberId: "s-1" })}`);
  });

  it("rejects a non-string merchantId claim", async () => {
    await expectRejected(`Bearer ${await mint({ merchantId: 42 })}`);
  });

  it("rejects an empty merchantId claim", async () => {
    await expectRejected(`Bearer ${await mint({ merchantId: "" })}`);
  });

  it("rejects a whitespace-only merchantId claim (review security F2)", async () => {
    await expectRejected(`Bearer ${await mint({ merchantId: "   " })}`);
  });

  it("rejects a token without exp (no eternal tokens)", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1" }, { noExp: true })}`,
    );
  });

  it("rejects a non-number exp claim", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1", exp: "9999999999" }, { noExp: true })}`,
    );
  });

  it("rejects a token without iss (D018)", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1" }, { noIss: true })}`,
    );
  });

  it("rejects a token with wrong aud (D018)", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1" }, { wrongAud: true })}`,
    );
  });

  it("rejects a token without iat (D018)", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1" }, { noIat: true })}`,
    );
  });

  it("rejects a lifetime over 24h (D018)", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m-1" }, { longLife: true })}`,
    );
  });

  it("rejects a zero-width merchantId (D018)", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "m\u200B-1" })}`,
    );
  });

  it("rejects a merchantId with inner whitespace (D018)", async () => {
    await expectRejected(`Bearer ${await mint({ merchantId: "m 1" })}`);
  });

  it("rejects an over-long merchantId (D018)", async () => {
    await expectRejected(
      `Bearer ${await mint({ merchantId: "a".repeat(65) })}`,
    );
  });

  it("drops a format-invalid subscriberId (D018)", async () => {
    const token = await mint({ merchantId: "m-1", subscriberId: "s 1" });
    const res = await request(probeApp().app)
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1" });
  });

  it("getAuth fails closed when the middleware is not mounted", async () => {
    const app = express();
    app.get("/open", (req, res) => {
      res.json(getAuth(req));
    });
    const res = await request(app).get("/open");
    expect(res.status).toBe(500);
  });

  // Ship security-F1: a future iat shrinks exp−iat and would bypass the cap.
  it("rejects an iat far in the future even when exp−iat is small (D018)", async () => {
    const token = await mint(
      { merchantId: "m-1" },
      { futureIatSeconds: 30 * 24 * 3600 },
    );
    const res = await request(probeApp().app)
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("accepts an iat inside the 60s clock-skew allowance", async () => {
    const token = await mint({ merchantId: "m-1" }, { futureIatSeconds: 30 });
    const res = await request(probeApp().app)
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1" });
  });
});
