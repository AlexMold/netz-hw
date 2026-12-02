import { describe, expect, it } from "vitest";
import {
  type AcceptedOffer,
  type CatalogOffer,
  type PlanInfo,
  type SubscriptionSnapshot,
  eligibleOffers,
} from "../src/domain/eligibility";

const DAY = 24 * 3600 * 1000;
const NOW = new Date("2026-12-02T12:00:00Z");

function sub(overrides?: Partial<SubscriptionSnapshot>): SubscriptionSnapshot {
  return {
    id: "sub-1",
    status: "active",
    planId: "p-1-pro",
    planPriceCents: 5000,
    createdAt: new Date(NOW.getTime() - 40 * DAY),
    ...overrides,
  };
}

const catalog: CatalogOffer[] = [
  { id: "o-pause", merchantId: "m-1", type: "pause", params: { days: 30 }, isActive: true, priority: 1 },
  { id: "o-down", merchantId: "m-1", type: "downgrade", params: { target_plan_id: "p-1-basic" }, isActive: true, priority: 2 },
  { id: "o-disc", merchantId: "m-1", type: "discount", params: { percent: 20, cycles: 1 }, isActive: true, priority: 3 },
];

const plans: PlanInfo[] = [
  { id: "p-1-pro", priceCents: 5000, isActive: true },
  { id: "p-1-basic", priceCents: 2500, isActive: true },
];

describe("eligibleOffers (D019, pure domain)", () => {
  it("returns all active catalog offers for a tenured active subscription, priority-ordered", () => {
    const result = eligibleOffers(sub(), [], catalog, plans, NOW);
    expect(result.map((o) => o.id)).toEqual(["o-pause", "o-down", "o-disc"]);
  });

  it("returns nothing for paused or cancelled subscriptions", () => {
    expect(eligibleOffers(sub({ status: "paused" }), [], catalog, plans, NOW)).toEqual([]);
    expect(eligibleOffers(sub({ status: "cancelled" }), [], catalog, plans, NOW)).toEqual([]);
  });

  it("tenure boundary: 29 days ineligible, 30 days eligible", () => {
    const justUnder = sub({ createdAt: new Date(NOW.getTime() - 30 * DAY + 1000) });
    const exactly = sub({ createdAt: new Date(NOW.getTime() - 30 * DAY) });
    expect(eligibleOffers(justUnder, [], catalog, plans, NOW)).toEqual([]);
    expect(eligibleOffers(exactly, [], catalog, plans, NOW)).toHaveLength(3);
  });

  it("cooldown boundary: same type accepted 89 days ago blocks, 90 days ago allows", () => {
    const recent: AcceptedOffer[] = [
      { offerType: "discount", acceptedAt: new Date(NOW.getTime() - 90 * DAY + 1000) },
    ];
    const old: AcceptedOffer[] = [
      { offerType: "discount", acceptedAt: new Date(NOW.getTime() - 90 * DAY) },
    ];
    expect(eligibleOffers(sub(), recent, catalog, plans, NOW).map((o) => o.type)).not.toContain("discount");
    expect(eligibleOffers(sub(), old, catalog, plans, NOW).map((o) => o.type)).toContain("discount");
  });

  it("cooldown is per type: a recent pause does not block discount", () => {
    const history: AcceptedOffer[] = [
      { offerType: "pause", acceptedAt: new Date(NOW.getTime() - 10 * DAY) },
    ];
    const types = eligibleOffers(sub(), history, catalog, plans, NOW).map((o) => o.type);
    expect(types).not.toContain("pause");
    expect(types).toContain("discount");
  });

  it("downgrade requires a cheaper ACTIVE plan", () => {
    const noCheaper = plans.filter((p) => p.id !== "p-1-basic");
    expect(eligibleOffers(sub(), [], catalog, noCheaper, NOW).map((o) => o.type)).not.toContain("downgrade");

    const inactiveBasic: PlanInfo[] = [
      { id: "p-1-pro", priceCents: 5000, isActive: true },
      { id: "p-1-basic", priceCents: 2500, isActive: false },
    ];
    expect(eligibleOffers(sub(), [], catalog, inactiveBasic, NOW).map((o) => o.type)).not.toContain("downgrade");
  });

  it("downgrade with a missing target plan is excluded", () => {
    const broken: CatalogOffer[] = [
      { id: "o-down", merchantId: "m-1", type: "downgrade", params: {}, isActive: true, priority: 2 },
    ];
    expect(eligibleOffers(sub(), [], broken, plans, NOW)).toEqual([]);
  });

  it("inactive catalog offers are excluded", () => {
    const mixed = catalog.map((o) => (o.type === "pause" ? { ...o, isActive: false } : o));
    expect(eligibleOffers(sub(), [], mixed, plans, NOW).map((o) => o.type)).toEqual(["downgrade", "discount"]);
  });
});
