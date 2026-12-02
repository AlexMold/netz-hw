import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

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
