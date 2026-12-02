import { Router } from "express";
import { getAuth, requireAuth } from "../middleware/auth";
import { listOrders } from "../repositories/orders";
import { orderRowsSchema, statusQuerySchema } from "../validation";

const router = Router();

// GET /v1/orders?status=paid — list the CURRENT merchant's orders.
// D011: reads go route → repository directly; bypassing the service layer
// is a first-implementation simplification (Part 2 commands use services).
router.get("/orders", requireAuth, async (req, res, next) => {
  const parsed = statusQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid status parameter" });
    return;
  }
  try {
    // Scope comes only from verified claims (D001/D003), never the client.
    const scope = getAuth(req);
    const rows = await listOrders(scope, parsed.data.status);
    const validated = orderRowsSchema.safeParse(rows);
    if (!validated.success) {
      // Fail closed (D004): log paths/codes only, never row values.
      console.error(
        "order row validation failed",
        validated.error.issues.map((i) => ({ path: i.path, code: i.code })),
      );
      res.status(500).json({ error: "internal error" });
      return;
    }
    res.json({ orders: validated.data });
  } catch (err) {
    // DB/driver failures: generic 500. Log the message only — never the
    // whole driver error: detail/query fields can carry row values (S4;
    // becomes live on Part 2 write paths).
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error(
      "orders query failed",
      err instanceof Error ? err.message : "unknown error",
    );
    res.status(500).json({ error: "internal error" });
  }
});

export default router;
