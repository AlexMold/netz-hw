import { createActor } from "xstate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	acceptOffer,
	fetchOffers,
	readSubscription,
	startCancellation,
} from "../src/api";
import { flowMachine } from "../src/machine";
import type { Subscription } from "../src/api";

vi.mock("../src/api", () => ({
	startCancellation: vi.fn(),
	fetchOffers: vi.fn(),
	acceptOffer: vi.fn(),
	readSubscription: vi.fn(),
	confirmCancellation: vi.fn(),
}));

const subscription: Subscription = {
	id: "sub-1",
	plan_id: "p-1-pro",
	status: "active",
	current_period_start: "2026-11-01T00:00:00.000Z",
	current_period_end: "2026-12-01T00:00:00.000Z",
	paused_until: null,
	discount_percent: 0,
};

const attempt = {
	id: "att-1",
	subscription_id: "sub-1",
	status: "started" as const,
};

const offers = [
	{ id: "offer-pause-m1", type: "pause" as const, params: { days: 30 }, priority: 1 },
	{
		id: "offer-discount-m1",
		type: "discount" as const,
		params: { percent: 20, cycles: 1 },
		priority: 3,
	},
];

function startActor() {
	const actor = createActor(flowMachine, {
		input: { token: "dev-token", subscription },
	});
	actor.start();
	return actor;
}

describe("flow wrapper machine (D029)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("start → offers → selecting, and the SHARED child reaches offers_presented", async () => {
		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockResolvedValue({ offers });
		const actor = startActor();

		actor.send({ type: "START" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches({ active: "selecting" })).toBe(true),
		);

		const snapshot = actor.getSnapshot();
		expect(snapshot.context.attempt?.id).toBe("att-1");
		expect(snapshot.context.offers).toHaveLength(2);
		// The lifecycle value comes from the shared config, not a UI copy.
		expect(snapshot.context.flowState).toBe("offers_presented");
		actor.stop();
	});

	it("selection is UI state; the domain lifecycle stays offers_presented", async () => {
		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockResolvedValue({ offers });
		const actor = startActor();
		actor.send({ type: "START" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches({ active: "selecting" })).toBe(true),
		);

		actor.send({ type: "SELECT_OFFER", offerId: "offer-discount-m1" });
		const snapshot = actor.getSnapshot();
		expect(snapshot.context.selectedOfferId).toBe("offer-discount-m1");
		expect(snapshot.context.flowState).toBe("offers_presented");
		actor.stop();
	});

	it("accept failure rolls back; the SHARED child never left offers_presented", async () => {
		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockResolvedValue({ offers });
		vi.mocked(acceptOffer).mockRejectedValue(new Error("request failed (409)"));
		const actor = startActor();
		actor.send({ type: "START" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches({ active: "selecting" })).toBe(true),
		);

		actor.send({ type: "SELECT_OFFER", offerId: "offer-discount-m1" });
		actor.send({ type: "ACCEPT" });
		// Optimistic projection is UI-only: the shared lifecycle stays server truth.
		expect(actor.getSnapshot().context.subscription.discount_percent).toBe(20);
		expect(actor.getSnapshot().context.flowState).toBe("offers_presented");

		await vi.waitFor(() =>
			expect(actor.getSnapshot().context.error).toBe("request failed (409)"),
		);
		const snapshot = actor.getSnapshot();
		expect(snapshot.matches({ active: "selecting" })).toBe(true);
		expect(snapshot.context.subscription.discount_percent).toBe(0);
		expect(snapshot.context.flowState).toBe("offers_presented");
		// The key survives the failure so a retry replays the same operation.
		expect(snapshot.context.idempotencyKey).toBeTruthy();
		actor.stop();
	});

	it("the SHARED child advances to offer_accepted only after the server confirms", async () => {
		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockResolvedValue({ offers });
		vi.mocked(acceptOffer).mockResolvedValue({
			replayed: false,
			attempt: { ...attempt, status: "offer_accepted" },
			outcome: { type: "discount", acceptedAt: "2026-12-02T12:00:00.000Z" },
		});
		vi.mocked(readSubscription).mockResolvedValue({ subscription });
		const actor = startActor();
		actor.send({ type: "START" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches({ active: "selecting" })).toBe(true),
		);

		actor.send({ type: "SELECT_OFFER", offerId: "offer-discount-m1" });
		actor.send({ type: "ACCEPT" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches({ active: "accepted" })).toBe(true),
		);
		expect(actor.getSnapshot().context.flowState).toBe("offer_accepted");
		actor.stop();
	});

	it("start failure → error state; RETRY calls start again", async () => {
		vi.mocked(startCancellation).mockRejectedValue(new Error("request failed (500)"));
		const actor = startActor();
		actor.send({ type: "START" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches("error")).toBe(true),
		);
		expect(actor.getSnapshot().context.error).toBe("request failed (500)");

		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockResolvedValue({ offers });
		actor.send({ type: "RETRY" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches({ active: "selecting" })).toBe(true),
		);
		expect(startCancellation).toHaveBeenCalledTimes(2);
		actor.stop();
	});

	it("offers failure → error; RETRY retries offers, not start", async () => {
		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockRejectedValue(new Error("request failed (500)"));
		const actor = startActor();
		actor.send({ type: "START" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches("error")).toBe(true),
		);

		vi.mocked(fetchOffers).mockResolvedValue({ offers });
		actor.send({ type: "RETRY" });
		await vi.waitFor(() =>
			expect(actor.getSnapshot().matches({ active: "selecting" })).toBe(true),
		);
		expect(startCancellation).toHaveBeenCalledTimes(1);
		expect(fetchOffers).toHaveBeenCalledTimes(2);
		actor.stop();
	});
});
