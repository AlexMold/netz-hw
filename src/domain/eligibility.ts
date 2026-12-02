// Offer eligibility (D019) — pure domain logic, no DB/HTTP imports.
// The numbers are documented DEMO assumptions, chosen to be boundary-testable:
// active-only, tenure >= 30 days, 90-day cooldown per accepted offer type,
// downgrade requires a cheaper ACTIVE plan. `now` is a parameter so tests
// never depend on the clock.

export type OfferType = "pause" | "downgrade" | "discount";

export interface CatalogOffer {
  id: string;
  merchantId: string;
  type: OfferType;
  params: {
    days?: number;
    target_plan_id?: string;
    percent?: number;
    cycles?: number;
  };
  isActive: boolean;
  priority: number;
}

export interface SubscriptionSnapshot {
  id: string;
  status: "active" | "paused" | "cancelled";
  planId: string;
  planPriceCents: number;
  createdAt: Date;
}

export interface PlanInfo {
  id: string;
  priceCents: number;
  isActive: boolean;
}

export interface AcceptedOffer {
  offerType: OfferType;
  acceptedAt: Date;
}

const DAY_MS = 24 * 3600 * 1000;
export const TENURE_DAYS = 30;
export const COOLDOWN_DAYS = 90;

function recentlyAccepted(
  history: AcceptedOffer[],
  type: OfferType,
  now: Date,
): boolean {
  return history.some(
    (h) =>
      h.offerType === type &&
      now.getTime() - h.acceptedAt.getTime() < COOLDOWN_DAYS * DAY_MS,
  );
}

function cheaperActivePlanExists(
  offer: CatalogOffer,
  sub: SubscriptionSnapshot,
  plans: PlanInfo[],
): boolean {
  const targetId = offer.params.target_plan_id;
  if (!targetId) return false;
  const target = plans.find((p) => p.id === targetId);
  return !!target && target.isActive && target.priceCents < sub.planPriceCents;
}

export function eligibleOffers(
  sub: SubscriptionSnapshot,
  history: AcceptedOffer[],
  catalog: CatalogOffer[],
  plans: PlanInfo[],
  now: Date,
): CatalogOffer[] {
  if (sub.status !== "active") return [];
  if (now.getTime() - sub.createdAt.getTime() < TENURE_DAYS * DAY_MS) return [];
  return catalog
    .filter((o) => o.isActive)
    .filter((o) => !recentlyAccepted(history, o.type, now))
    .filter((o) => o.type !== "downgrade" || cheaperActivePlanExists(o, sub, plans))
    .sort((a, b) => a.priority - b.priority);
}
