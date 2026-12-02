// Cancellation service (D008/D011): commands orchestrate repositories and
// pure domain rules. Reads (offers listing) stay thin. Rows are zod-parsed
// at this boundary (D004) — malformed data fails closed, never reaches the
// domain or the client.
import { randomUUID } from "node:crypto";
import { pool } from "../db";
import { conflict, notFound } from "../errors";
import {
  type AcceptedOffer,
  type CatalogOffer,
  type PlanInfo,
  type SubscriptionSnapshot,
  eligibleOffers,
} from "../domain/eligibility";
import {
  attemptRowSchema,
  offerRowSchema,
  outcomeSchema,
  planRowSchema,
  subscriptionRowSchema,
} from "../validation";
import * as attemptsRepo from "../repositories/attempts";
import * as offersRepo from "../repositories/offers";
import type { SubscriberScope } from "../repositories/scope";
import * as subscriptionsRepo from "../repositories/subscriptions";

function parseSubscription(row: unknown): SubscriptionSnapshot & {
  discountPercent: number;
  merchantId: string;
  subscriberId: string;
} {
  const parsed = subscriptionRowSchema.safeParse(row);
  if (!parsed.success) {
    // Fail closed (D004): log codes/paths only, never row values.
    console.error(
      "subscription row validation failed",
      parsed.error.issues.map((i) => ({ path: i.path, code: i.code })),
    );
    throw new Error("malformed subscription row");
  }
  const r = parsed.data;
  return {
    id: r.id,
    merchantId: r.merchant_id,
    subscriberId: r.subscriber_id,
    status: r.status,
    planId: r.plan_id,
    // Price is resolved against the plan catalog by the caller.
    planPriceCents: 0,
    createdAt: r.created_at,
    discountPercent: r.discount_percent ?? 0,
  };
}

function parseCatalog(rows: unknown[]): CatalogOffer[] {
  return rows.map((row) => {
    const parsed = offerRowSchema.safeParse(row);
    if (!parsed.success) {
      console.error(
        "offer row validation failed",
        parsed.error.issues.map((i) => ({ path: i.path, code: i.code })),
      );
      throw new Error("malformed offer row");
    }
    const r = parsed.data;
    return {
      id: r.id,
      merchantId: r.merchant_id,
      type: r.type,
      params: r.params,
      isActive: r.is_active,
      priority: r.priority,
    };
  });
}

function parsePlans(rows: unknown[]): PlanInfo[] {
  return rows.map((row) => {
    const parsed = planRowSchema.safeParse(row);
    if (!parsed.success) throw new Error("malformed plan row");
    return {
      id: parsed.data.id,
      priceCents: parsed.data.price_cents,
      isActive: parsed.data.is_active,
    };
  });
}

function parseHistory(rows: unknown[]): AcceptedOffer[] {
  const history: AcceptedOffer[] = [];
  for (const row of rows) {
    const outcome = (row as { outcome?: unknown }).outcome;
    const parsed = outcomeSchema.safeParse(outcome);
    if (parsed.success) {
      history.push({
        offerType: parsed.data.type,
        acceptedAt: parsed.data.acceptedAt,
      });
    }
    // A malformed historical outcome is skipped for cooldown purposes but
    // logged — fail-open on history would weaken the cooldown, so log loudly.
    else {
      console.error("malformed historical outcome skipped");
    }
  }
  return history;
}

export async function startCancellation(
  scope: SubscriberScope,
  subscriptionId: string,
): Promise<{ attempt: unknown; subscription: unknown }> {
  const subRow = await subscriptionsRepo.getSubscription(pool, scope, subscriptionId);
  if (subRow == null) throw notFound();
  const sub = parseSubscription(subRow);
  if (sub.status !== "active") throw conflict();

  // One open attempt per subscription: repeat start returns the existing one.
  const existing = await attemptsRepo.getOpenAttempt(pool, scope, subscriptionId);
  if (existing != null) {
    const parsed = attemptRowSchema.safeParse(existing);
    if (!parsed.success) throw new Error("malformed attempt row");
    return { attempt: parsed.data, subscription: subRow };
  }

  const created = await attemptsRepo.createAttempt(
    pool,
    scope,
    randomUUID(),
    subscriptionId,
  );
  const parsed = attemptRowSchema.safeParse(created);
  if (!parsed.success) throw new Error("malformed attempt row");
  return { attempt: parsed.data, subscription: subRow };
}

export async function getEligibleOffers(
  scope: SubscriberScope,
  attemptId: string,
): Promise<CatalogOffer[]> {
  const attemptRow = await attemptsRepo.getAttempt(pool, scope, attemptId);
  if (attemptRow == null) throw notFound();
  const attempt = attemptRowSchema.safeParse(attemptRow);
  if (!attempt.success) throw new Error("malformed attempt row");
  if (attempt.data.status === "confirmed" || attempt.data.status === "abandoned") {
    throw conflict();
  }

  const subRow = await subscriptionsRepo.getSubscription(
    pool,
    scope,
    attempt.data.subscription_id,
  );
  if (subRow == null) throw notFound();
  const sub = parseSubscription(subRow);

  const [catalogRows, planRows, historyRows] = await Promise.all([
    offersRepo.listActiveOffers(pool, scope.merchantId),
    offersRepo.listPlans(pool, scope.merchantId),
    attemptsRepo.listAcceptedOutcomes(pool, scope, attempt.data.subscription_id),
  ]);
  const catalog = parseCatalog(catalogRows);
  const plans = parsePlans(planRows);
  const currentPlan = plans.find((p) => p.id === sub.planId);
  if (!currentPlan) throw new Error("subscription plan missing from catalog");
  sub.planPriceCents = currentPlan.priceCents;

  return eligibleOffers(sub, parseHistory(historyRows), catalog, plans, new Date());
}
