import { Router } from "express";
import { z } from "zod";
import { pool } from "../db";
import { AppError, notFound } from "../errors";
import { getAuth, requireAuth, requireSubscriber } from "../middleware/auth";
import { getSubscription } from "../repositories/subscriptions";
import { subscriptionRowSchema } from "../validation";

const router = Router();
router.use(requireAuth, requireSubscriber);

const idParam = z.string().min(1).max(64);

// GET /v1/subscriptions/:id — supporting read for the UI (D025).
// D011: reads go route → repository directly; bypassing the service layer
// is a first-implementation simplification (commands use services).
router.get("/subscriptions/:id", async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "invalid request" });
    return;
  }
  const auth = getAuth(req);
  const scope = {
    merchantId: auth.merchantId,
    subscriberId: auth.subscriberId ?? "",
  };
  try {
    const row = await getSubscription(pool, scope, id.data);
    if (row == null) throw notFound();
    const parsed = subscriptionRowSchema.safeParse(row);
    if (!parsed.success) {
      // Fail closed (D004): malformed rows never reach the client.
      console.error(
        "subscription row validation failed",
        parsed.error.issues.map((i) => ({ path: i.path, code: i.code })),
      );
      res.status(500).json({ error: "internal error" });
      return;
    }
    res.json({ subscription: parsed.data });
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    throw err;
  }
});

export default router;
