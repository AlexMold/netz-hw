import { z } from "zod";

// Documented assumption (D007): the assessment provides no status enum.
export const ORDER_STATUSES = [
  "pending",
  "paid",
  "refunded",
  "cancelled",
] as const;

// Request boundary (D004): status must be a single allowlisted string.
// Missing, empty, repeated (array), or unknown values all fail here.
export const statusQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES),
});

// Response boundary (D004): DB rows are validated before serialization;
// malformed rows fail closed with a generic 500, never reach the client.
export const orderRowSchema = z.object({
  id: z.string().min(1),
  total_cents: z.number().int(),
  status: z.enum(ORDER_STATUSES),
});

export const orderRowsSchema = z.array(orderRowSchema);

// Part 2 row schemas (D004): DB rows are parsed at the service boundary;
// malformed rows fail closed. Dates coerce (pg returns Date, JSON strings
// are accepted too).
export const subscriptionRowSchema = z.object({
  id: z.string().min(1),
  merchant_id: z.string().min(1),
  subscriber_id: z.string().min(1),
  plan_id: z.string().min(1),
  status: z.enum(["active", "paused", "cancelled"]),
  current_period_start: z.coerce.date(),
  current_period_end: z.coerce.date(),
  paused_until: z.coerce.date().nullable(),
  discount_percent: z.number().int().nullable(),
  created_at: z.coerce.date(),
});

export const offerTypeSchema = z.enum(["pause", "downgrade", "discount"]);

export const offerRowSchema = z.object({
  id: z.string().min(1),
  merchant_id: z.string().min(1),
  type: offerTypeSchema,
  params: z.object({
    days: z.number().int().positive().optional(),
    target_plan_id: z.string().min(1).optional(),
    percent: z.number().int().min(1).max(100).optional(),
    cycles: z.number().int().positive().optional(),
  }),
  is_active: z.boolean(),
  priority: z.number().int(),
});

export const attemptRowSchema = z.object({
  id: z.string().min(1),
  merchant_id: z.string().min(1),
  subscriber_id: z.string().min(1),
  subscription_id: z.string().min(1),
  idempotency_key: z.string().nullable(),
  status: z.enum(["started", "offer_accepted", "confirmed", "abandoned"]),
  accepted_offer_id: z.string().nullable(),
  outcome: z.unknown().nullable(),
  created_at: z.coerce.date(),
  completed_at: z.coerce.date().nullable(),
});

export const planRowSchema = z.object({
  id: z.string().min(1),
  price_cents: z.number().int(),
  is_active: z.boolean(),
});

// Outcome snapshot written on accept (D020): replayed verbatim on retry.
export const outcomeSchema = z.object({
  type: offerTypeSchema,
  acceptedAt: z.coerce.date(),
});

export const idempotencyKeySchema = z.string().min(1).max(128);
