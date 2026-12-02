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
