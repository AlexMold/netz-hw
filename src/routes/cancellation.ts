import { Router } from "express";
import type { Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../errors";
import { getAuth, requireAuth, requireSubscriber } from "../middleware/auth";
import type { SubscriberScope } from "../repositories/scope";
import {
  acceptOffer,
  confirmCancellation,
  getEligibleOffers,
  startCancellation,
} from "../services/cancellation";
import { idempotencyKeySchema } from "../validation";

const router = Router();
router.use(requireAuth, requireSubscriber);

const idParam = z.string().min(1).max(64);
const acceptBody = z.object({ offerId: z.string().min(1).max(64) });

function scopeOf(req: Request): SubscriberScope {
  const auth = getAuth(req);
  // subscriberId presence is guaranteed by requireSubscriber.
  return { merchantId: auth.merchantId, subscriberId: auth.subscriberId ?? "" };
}

// AppError carries a client-safe generic message; anything else propagates
// to the app error handler (generic 500, message-only log).
function handleError(err: unknown, res: Response): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  throw err;
}

// POST /v1/subscriptions/:id/cancellation — start (repeat returns the open attempt).
router.post("/subscriptions/:id/cancellation", async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "invalid request" });
    return;
  }
  try {
    res.json(await startCancellation(scopeOf(req), id.data));
  } catch (err) {
    handleError(err, res);
  }
});

// GET /v1/cancellation-attempts/:id/offers — eligible offers (pure domain rules).
router.get("/cancellation-attempts/:id/offers", async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "invalid request" });
    return;
  }
  try {
    res.json({ offers: await getEligibleOffers(scopeOf(req), id.data) });
  } catch (err) {
    handleError(err, res);
  }
});

// POST /v1/cancellation-attempts/:id/accept — Idempotency-Key REQUIRED (D020).
router.post("/cancellation-attempts/:id/accept", async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  const key = idempotencyKeySchema.safeParse(req.headers["idempotency-key"]);
  const body = acceptBody.safeParse(req.body);
  if (!id.success || !key.success || !body.success) {
    res.status(400).json({ error: "invalid request" });
    return;
  }
  try {
    res.json(await acceptOffer(scopeOf(req), id.data, body.data.offerId, key.data));
  } catch (err) {
    handleError(err, res);
  }
});

// POST /v1/cancellation-attempts/:id/confirm — state-based idempotent.
router.post("/cancellation-attempts/:id/confirm", async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "invalid request" });
    return;
  }
  try {
    res.json(await confirmCancellation(scopeOf(req), id.data));
  } catch (err) {
    handleError(err, res);
  }
});

export default router;
