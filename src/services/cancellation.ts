// Cancellation service (D008/D011): commands orchestrate repositories and
// pure domain rules. Reads (offers listing) stay thin. Rows are zod-parsed
// at this boundary (D004) — malformed data fails closed, never reaches the
// domain or the client.
import { randomUUID } from "node:crypto";
import { pool } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import {
  type AcceptedOffer,
  type CatalogOffer,
  type PlanInfo,
  type SubscriptionSnapshot,
  eligibleOffers,
} from "../domain/eligibility";
import { canAcceptOffer } from "../domain/invariants";
import { applyEvent } from "../domain/cancellation-machine";
import {
  attemptRowSchema,
  idempotencyKeySchema,
  offerRowSchema,
  outcomeSchema,
  planRowSchema,
  subscriptionRowSchema,
} from "../validation";
import * as attemptsRepo from "../repositories/attempts";
import * as offersRepo from "../repositories/offers";
import type { SubscriberScope } from "../repositories/scope";
import * as subscriptionsRepo from "../repositories/subscriptions";
import { withTransaction } from "../repositories/transaction";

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
  // "At most one open attempt" is a business invariant (D008): the
  // check-then-insert must be serialized against concurrent starts, so it
  // runs in ONE transaction with the subscription row locked FIRST. Without
  // the lock two concurrent starts both see no open attempt and both insert
  // (ship review C2-F1).
  return withTransaction(pool, async (client) => {
    const subRow = await subscriptionsRepo.lockSubscription(
      client,
      scope,
      subscriptionId,
    );
    if (subRow == null) throw notFound();
    const sub = parseSubscription(subRow);
    if (sub.status !== "active") throw conflict();

    // One open attempt per subscription: repeat start returns the existing one.
    const existing = await attemptsRepo.getOpenAttempt(
      client,
      scope,
      subscriptionId,
    );
    if (existing != null) {
      const parsed = attemptRowSchema.safeParse(existing);
      if (!parsed.success) throw new Error("malformed attempt row");
      return { attempt: parsed.data, subscription: subRow };
    }

    const created = await attemptsRepo.createAttempt(
      client,
      scope,
      randomUUID(),
      subscriptionId,
    );
    const parsed = attemptRowSchema.safeParse(created);
    if (!parsed.success) throw new Error("malformed attempt row");
    return { attempt: parsed.data, subscription: subRow };
  });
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

const DAY_MS = 24 * 3600 * 1000;

function buildOutcome(offer: CatalogOffer): Record<string, unknown> {
  const acceptedAt = new Date().toISOString();
  if (offer.type === "pause") {
    const days = offer.params.days;
    if (!days) throw conflict();
    return {
      type: offer.type,
      acceptedAt,
      pausedUntil: new Date(Date.now() + days * DAY_MS).toISOString(),
    };
  }
  if (offer.type === "downgrade") {
    const target = offer.params.target_plan_id;
    if (!target) throw conflict();
    return { type: offer.type, acceptedAt, planId: target };
  }
  const percent = offer.params.percent;
  if (!percent) throw conflict();
  return {
    type: offer.type,
    acceptedAt,
    percent,
    cycles: offer.params.cycles ?? 1,
  };
}

function replayResult(row: unknown): {
  replayed: boolean;
  attempt: unknown;
  outcome: unknown;
} {
  const parsed = attemptRowSchema.safeParse(row);
  if (!parsed.success) throw new Error("malformed attempt row");
  return {
    replayed: true,
    attempt: parsed.data,
    outcome: parsed.data.outcome,
  };
}

// Idempotent accept (D008/D020). Layer 1: the unique key slot — a same-key
// retry replays the stored outcome. Layer 2: the domain invariant under
// SELECT ... FOR UPDATE — a different key on an applied operation fails 409.
// Everything (claim, effect, outcome) happens in ONE transaction.
export async function acceptOffer(
  scope: SubscriberScope,
  attemptId: string,
  offerId: string,
  key: string,
): Promise<{ replayed: boolean; attempt: unknown; outcome: unknown }> {
  const keyParsed = idempotencyKeySchema.safeParse(key);
  if (!keyParsed.success) throw badRequest();
  const validKey = keyParsed.data;

  // Cheap replay path: the key is already recorded.
  const prior = await attemptsRepo.getAttemptByKey(pool, scope, validKey);
  if (prior != null) {
    // The path id must name the key's attempt (ship security-F4): a keyed
    // request to a different attempt is a conflict, not a replay.
    const priorParsed = attemptRowSchema.safeParse(prior);
    if (!priorParsed.success) throw new Error("malformed attempt row");
    if (priorParsed.data.id !== attemptId) throw conflict();
    return replayResult(prior);
  }

  try {
    return await withTransaction(pool, async (client) => {
      const attemptRow = await attemptsRepo.getAttempt(client, scope, attemptId);
      if (attemptRow == null) throw notFound();
      const attempt = attemptRowSchema.safeParse(attemptRow);
      if (!attempt.success) throw new Error("malformed attempt row");
      // This pre-lock read ONLY resolves the subscription to lock. Status and
      // key decisions happen AFTER the lock (below): a winner can commit
      // between the cheap lookup and this read, and a pre-lock 409 would
      // reject a same-key duplicate that must replay 200 (security recheck).

      // Lock FIRST: concurrent different-key accepts serialize here, and the
      // invariant below sees the freshest committed state.
      const locked = await subscriptionsRepo.lockSubscription(
        client,
        scope,
        attempt.data.subscription_id,
      );
      if (locked == null) throw notFound();
      const sub = parseSubscription(locked);

      // Re-read the attempt AFTER the lock (ship test-F2): a concurrent
      // same-key winner may have committed while we waited on the row lock.
      // The pre-lock snapshot is stale — the fresh row decides replay vs
      // conflict, so a duplicate send replays 200 instead of failing the
      // cooldown re-check with 409.
      const freshRow = await attemptsRepo.getAttempt(client, scope, attemptId);
      if (freshRow == null) throw notFound();
      const fresh = attemptRowSchema.safeParse(freshRow);
      if (!fresh.success) throw new Error("malformed attempt row");
      if (fresh.data.idempotency_key === validKey) return replayResult(freshRow);
      if (fresh.data.status !== "started") throw conflict();

      const [catalogRows, planRows, historyRows] = await Promise.all([
        offersRepo.listActiveOffers(client, scope.merchantId),
        offersRepo.listPlans(client, scope.merchantId),
        attemptsRepo.listAcceptedOutcomes(client, scope, sub.id),
      ]);
      const catalog = parseCatalog(catalogRows);
      const plans = parsePlans(planRows);
      const currentPlan = plans.find((p) => p.id === sub.planId);
      if (!currentPlan) throw new Error("subscription plan missing from catalog");
      sub.planPriceCents = currentPlan.priceCents;

      // Re-check eligibility AND the invariant against the locked state —
      // never trust what the client saw earlier.
      const eligible = eligibleOffers(
        sub,
        parseHistory(historyRows),
        catalog,
        plans,
        new Date(),
      );
      const offer = eligible.find((o) => o.id === offerId);
      if (!offer || !canAcceptOffer(sub, offer, plans)) throw conflict();

      const outcome = buildOutcome(offer);
      // Claim the key slot atomically; null = the attempt already carries a
      // key (different-key duplicate) -> 409. A unique violation (concurrent
      // same key) throws 23505 and is handled below as a replay.
      const claimed = await attemptsRepo.setAcceptance(
        client,
        scope,
        attemptId,
        validKey,
        offerId,
        outcome,
      );
      if (claimed == null) throw conflict();

      if (offer.type === "pause") {
        await subscriptionsRepo.applyPause(
          client,
          scope,
          sub.id,
          new Date(String(outcome.pausedUntil)),
        );
      } else if (offer.type === "downgrade") {
        await subscriptionsRepo.applyDowngrade(
          client,
          scope,
          sub.id,
          String(outcome.planId),
        );
      } else {
        await subscriptionsRepo.applyDiscount(
          client,
          scope,
          sub.id,
          Number(outcome.percent),
        );
      }

      return { replayed: false, attempt: claimed, outcome };
    });
  } catch (err) {
    // Concurrent same-key race: the loser hits the unique constraint; the
    // winner's outcome is the replay source.
    if ((err as { code?: string }).code === "23505") {
      const winner = await attemptsRepo.getAttemptByKey(pool, scope, validKey);
      if (winner != null) {
        // Same binding as the cheap replay path (ship code-F2): the key must
        // belong to the attempt named in the path, never another attempt.
        const winnerParsed = attemptRowSchema.safeParse(winner);
        if (!winnerParsed.success) throw new Error("malformed attempt row");
        if (winnerParsed.data.id !== attemptId) throw conflict();
        return replayResult(winner);
      }
      // The key is unique per MERCHANT (D020) while the lookup is subscriber-
      // scoped: another subscriber of this merchant owns the key. Answer a
      // generic conflict — never a 500, never another subscriber's row
      // (ship security-F2).
      throw conflict();
    }
    throw err;
  }
}

// State-based idempotent confirm (machine-validated). A repeat confirm
// replays the final state; abandoned attempts conflict.
export async function confirmCancellation(
  scope: SubscriberScope,
  attemptId: string,
): Promise<{ attempt: unknown; subscription: unknown }> {
  const attemptRow = await attemptsRepo.getAttempt(pool, scope, attemptId);
  if (attemptRow == null) throw notFound();
  const attempt = attemptRowSchema.safeParse(attemptRow);
  if (!attempt.success) throw new Error("malformed attempt row");

  if (attempt.data.status === "confirmed") {
    const subRow = await subscriptionsRepo.getSubscription(
      pool,
      scope,
      attempt.data.subscription_id,
    );
    return { attempt: attempt.data, subscription: subRow };
  }
  if (attempt.data.status === "abandoned") throw conflict();

  const next = applyEvent(attempt.data.status, { type: "CONFIRM" });
  if (!next.changed || next.value !== "confirmed") throw conflict();

  return withTransaction(pool, async (client) => {
    const confirmed = await attemptsRepo.confirmAttempt(client, scope, attemptId);
    if (confirmed == null) {
      // Raced with another confirm/abandon: re-read inside the transaction.
      const fresh = await attemptsRepo.getAttempt(client, scope, attemptId);
      const parsed = attemptRowSchema.safeParse(fresh);
      if (parsed.success && parsed.data.status === "confirmed") {
        const subRow = await subscriptionsRepo.getSubscription(
          client,
          scope,
          parsed.data.subscription_id,
        );
        return { attempt: parsed.data, subscription: subRow };
      }
      throw conflict();
    }
    await subscriptionsRepo.cancelSubscription(
      client,
      scope,
      attempt.data.subscription_id,
    );
    const subRow = await subscriptionsRepo.getSubscription(
      client,
      scope,
      attempt.data.subscription_id,
    );
    const parsed = attemptRowSchema.safeParse(confirmed);
    if (!parsed.success) throw new Error("malformed attempt row");
    return { attempt: parsed.data, subscription: subRow };
  });
}
