import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

// Regression guard for review C4 (task 3): without the fail-closed error
// middleware Express answers malformed JSON with an HTML page carrying a
// stack trace and filesystem paths.
describe("app error handling", () => {
  it("rejects malformed JSON with a generic 400 and no internals", async () => {
    const res = await request(createApp())
      .post("/v1/orders")
      .set("Content-Type", "application/json")
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body).toEqual({ error: "invalid JSON body" });
  });
});
