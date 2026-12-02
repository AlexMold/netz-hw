import express from "express";
import { SignJWT } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { getAuth, requireAuth } from "../src/middleware/auth";

const key = new TextEncoder().encode(process.env.JWT_SECRET);

async function mint(
  claims: Record<string, unknown>,
  opts?: { expired?: boolean; wrongSecret?: boolean; noExp?: boolean },
): Promise<string> {
  let jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt();
  if (!opts?.noExp) {
    jwt = opts?.expired
      ? jwt.setExpirationTime("-1s")
      : jwt.setExpirationTime("1h");
  }
  const signingKey = opts?.wrongSecret
    ? new TextEncoder().encode("a-different-secret")
    : key;
  return jwt.sign(signingKey);
}

function probeApp() {
  const app = express();
  app.get("/probe", requireAuth, (req, res) => {
    res.json(getAuth(req));
  });
  return app;
}

describe("requireAuth (D001, tenant-auth spec)", () => {
  it("accepts a valid merchant-scoped token and exposes req.auth", async () => {
    const token = await mint({ merchantId: "m-1" });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1" });
  });

  it("passes subscriberId through when present (Part 2 headroom)", async () => {
    const token = await mint({ merchantId: "m-1", subscriberId: "s-1" });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ merchantId: "m-1", subscriberId: "s-1" });
  });

  it("rejects a missing Authorization header with 401", async () => {
    const res = await request(probeApp()).get("/probe");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "unauthorized" });
  });

  it("rejects a non-Bearer scheme with 401", async () => {
    const token = await mint({ merchantId: "m-1" });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Basic ${token}`);
    expect(res.status).toBe(401);
  });

  it("rejects a garbage token with 401", async () => {
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", "Bearer not-a-jwt");
    expect(res.status).toBe(401);
  });

  it("rejects a token signed with the wrong secret with 401", async () => {
    const token = await mint({ merchantId: "m-1" }, { wrongSecret: true });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("rejects an expired token with 401", async () => {
    const token = await mint({ merchantId: "m-1" }, { expired: true });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("rejects a token without the merchantId claim with 401", async () => {
    const token = await mint({ subscriberId: "s-1" });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("rejects a non-string merchantId claim with 401", async () => {
    const token = await mint({ merchantId: 42 });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("rejects a token without exp (no eternal tokens) with 401", async () => {
    const token = await mint({ merchantId: "m-1" }, { noExp: true });
    const res = await request(probeApp())
      .get("/probe")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("getAuth fails closed when the middleware is not mounted", async () => {
    const app = express();
    app.get("/open", (req, res) => {
      res.json(getAuth(req));
    });
    const res = await request(app).get("/open");
    expect(res.status).toBe(500);
  });
});
