import { beforeEach, describe, expect, it, vi } from "vitest";
import { listOrders } from "../src/repositories/orders";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("../src/db", () => ({ pool: { query: queryMock } }));

const SCOPED_SQL =
  "SELECT id, total_cents, status FROM orders WHERE merchant_id = $1 AND status = $2 ORDER BY id LIMIT 100";

beforeEach(() => {
  queryMock.mockReset();
});

describe("orders repository (D003, orders-api spec)", () => {
  it("binds merchant_id and status as parameters and returns rows", async () => {
    const rows = [{ id: "o-1", total_cents: 1200, status: "paid" }];
    queryMock.mockResolvedValue({ rows });

    const result = await listOrders({ merchantId: "m-1" }, "paid");

    expect(queryMock).toHaveBeenCalledWith(SCOPED_SQL, ["m-1", "paid"]);
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual(rows);
  });

  it("binds an injection payload as a value, never into SQL text", async () => {
    queryMock.mockResolvedValue({ rows: [] });
    const payload = "' OR '1'='1";

    await listOrders({ merchantId: "m-1" }, payload);

    expect(queryMock).toHaveBeenCalledWith(SCOPED_SQL, ["m-1", payload]);
    expect(queryMock).toHaveBeenCalledTimes(1);
    // Every call must use the static scoped SQL (review F2: an extra
    // unscoped or interpolated query before/after must fail this test).
    for (const call of queryMock.mock.calls) {
      expect(call[0]).toBe(SCOPED_SQL);
    }
  });

  it("trims a padded merchantId before binding", async () => {
    queryMock.mockResolvedValue({ rows: [] });
    await listOrders({ merchantId: " m-1 " }, "paid");
    expect(queryMock).toHaveBeenCalledWith(SCOPED_SQL, ["m-1", "paid"]);
  });

  it("rejects an empty merchantId before any query runs", async () => {
    await expect(listOrders({ merchantId: "" }, "paid")).rejects.toThrow(
      "merchantId",
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects a whitespace-only merchantId before any query runs", async () => {
    await expect(listOrders({ merchantId: "   " }, "paid")).rejects.toThrow(
      "merchantId",
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("cannot be called without merchantId (type-level AND runtime, D003)", async () => {
    // @ts-expect-error merchantId is required by the scope type
    const p = listOrders({}, "paid");
    await expect(p).rejects.toThrow("merchantId");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects a null scope at runtime", async () => {
    // @ts-expect-error null is not a valid scope
    const p = listOrders(null, "paid");
    await expect(p).rejects.toThrow(
      "listOrders requires a non-empty merchantId scope",
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects a non-string merchantId without coercing (review N2/F1)", async () => {
    // @ts-expect-error merchantId must be a string, not a number
    const p = listOrders({ merchantId: 42 }, "paid");
    await expect(p).rejects.toThrow(
      "listOrders requires a non-empty merchantId scope",
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects an inherited merchantId (review N1: own properties only)", async () => {
    const scope: { merchantId: string } = Object.create({ merchantId: "m-1" });
    await expect(listOrders(scope, "paid")).rejects.toThrow(
      "listOrders requires a non-empty merchantId scope",
    );
    expect(queryMock).not.toHaveBeenCalled();
  });
});
