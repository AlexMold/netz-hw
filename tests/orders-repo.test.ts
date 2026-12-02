import { beforeEach, describe, expect, it, vi } from "vitest";
import { listOrders } from "../src/repositories/orders";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("../src/db", () => ({ pool: { query: queryMock } }));

const SCOPED_SQL =
  "SELECT id, total_cents, status FROM orders WHERE merchant_id = $1 AND status = $2";

beforeEach(() => {
  queryMock.mockReset();
});

describe("orders repository (D003, orders-api spec)", () => {
  it("binds merchant_id and status as parameters and returns rows", async () => {
    const rows = [{ id: "o-1", total_cents: 1200, status: "paid" }];
    queryMock.mockResolvedValue({ rows });

    const result = await listOrders({ merchantId: "m-1" }, "paid");

    expect(queryMock).toHaveBeenCalledWith(SCOPED_SQL, ["m-1", "paid"]);
    expect(result).toEqual(rows);
  });

  it("binds an injection payload as a value, never into SQL text", async () => {
    queryMock.mockResolvedValue({ rows: [] });
    const payload = "' OR '1'='1";

    await listOrders({ merchantId: "m-1" }, payload);

    expect(queryMock).toHaveBeenCalledWith(SCOPED_SQL, ["m-1", payload]);
    const sql = queryMock.mock.calls.at(0)?.[0] ?? "";
    expect(sql).not.toContain("OR '1'='1");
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
    await expect(p).rejects.toThrow("merchantId");
    expect(queryMock).not.toHaveBeenCalled();
  });
});
