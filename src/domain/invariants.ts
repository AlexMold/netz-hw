// Subscription-level accept invariants (D008) — pure domain, no DB/HTTP.
// These run INSIDE the accept transaction after the row lock, against the
// freshest state: they are the second layer behind the idempotency key
// (a different key on an already-applied operation must fail).
import type { CatalogOffer, PlanInfo, SubscriptionSnapshot } from "./eligibility";

export interface AcceptState extends SubscriptionSnapshot {
  discountPercent: number;
}

export function canAcceptOffer(
  sub: AcceptState,
  offer: CatalogOffer,
  plans: PlanInfo[],
): boolean {
  if (sub.status !== "active") return false;
  // One active discount per subscription: a second accept must not stack.
  if (offer.type === "discount" && sub.discountPercent !== 0) return false;
  if (offer.type === "downgrade") {
    const targetId = offer.params.target_plan_id;
    if (!targetId) return false;
    const target = plans.find((p) => p.id === targetId);
    if (!target?.isActive || target.priceCents >= sub.planPriceCents) {
      return false;
    }
  }
  return true;
}
