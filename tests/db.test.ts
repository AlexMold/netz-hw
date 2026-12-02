import { describe, expect, it, vi } from "vitest";
import { pool } from "../src/db";

// Ship review C4: pg-pool re-emits idle-client errors on the pool; without
// a listener the EventEmitter throws and the process dies. Emitting the
// event directly pins the listener (fails with an uncaught error without it).
describe("pg pool idle-error handling", () => {
  it("logs idle client errors instead of crashing the process", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => pool.emit("error", new Error("idle client terminated"))).not.toThrow();
    expect(spy).toHaveBeenCalledWith("idle pg client error", "idle client terminated");
    spy.mockRestore();
  });
});
