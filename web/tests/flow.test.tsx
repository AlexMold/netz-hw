import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CancellationFlow } from "../src/CancellationFlow";
import {
	ApiError,
	type Subscription,
	acceptOffer,
	confirmCancellation,
	fetchOffers,
	readSubscription,
	startCancellation,
} from "../src/api";

vi.mock("../src/api", async (importOriginal) => ({
	...(await importOriginal<typeof import("../src/api")>()),
	startCancellation: vi.fn(),
	fetchOffers: vi.fn(),
	acceptOffer: vi.fn(),
	confirmCancellation: vi.fn(),
	readSubscription: vi.fn(),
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

const discounted: Subscription = { ...subscription, discount_percent: 20 };
const cancelled: Subscription = { ...subscription, status: "cancelled" };

const acceptResult = {
	replayed: false,
	attempt: { ...attempt, status: "offer_accepted" as const },
	outcome: {
		type: "discount" as const,
		acceptedAt: "2026-12-02T12:00:00.000Z",
		percent: 20,
		cycles: 1,
	},
};

// Reads a definition-list field by its term, so assertions target the
// rendered subscription rather than incidental text elsewhere on the page.
function field(term: string): string {
	const dt = [...document.querySelectorAll("dt")].find(
		(n) => n.textContent === term,
	);
	return dt?.nextElementSibling?.textContent ?? "";
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

async function toOffers() {
	render(<CancellationFlow token="dev-token" subscription={subscription} />);
	fireEvent.click(screen.getByRole("button", { name: "Cancel subscription" }));
	await screen.findByLabelText("Pause for 30 days");
}

function selectDiscount() {
	fireEvent.click(screen.getByLabelText("20% off for 1 billing cycle(s)"));
}

describe("accept / confirm flow (task 13, D030)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockResolvedValue({ offers });
		vi.mocked(readSubscription).mockResolvedValue({ subscription: discounted });
		vi.mocked(confirmCancellation).mockResolvedValue({
			attempt: { ...attempt, status: "confirmed" },
			subscription: cancelled,
		});
	});

	afterEach(cleanup);

	it("applies the effect optimistically, then reconciles with the server", async () => {
		const accept = deferred<typeof acceptResult>();
		vi.mocked(acceptOffer).mockReturnValue(accept.promise);
		await toOffers();
		selectDiscount();
		expect(field("Discount")).toBe("0%");

		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));
		// Optimistic: the effect is on screen before the server answered.
		expect(field("Discount")).toBe("20%");
		expect(screen.getByRole("status").textContent).toBe("Applying your offer…");
		expect(readSubscription).not.toHaveBeenCalled();

		accept.resolve(acceptResult);
		await screen.findByText("Offer applied");
		expect(readSubscription).toHaveBeenCalledWith("dev-token", "sub-1");
		expect(field("Discount")).toBe("20%");
	});

	it.each([
		["409 conflict", new ApiError(409, "request failed (409)")],
		["500 server error", new ApiError(500, "request failed (500)")],
		["network failure", new TypeError("Failed to fetch")],
	])("rolls back on %s and keeps a retry path", async (_label, failure) => {
		vi.mocked(acceptOffer).mockRejectedValue(failure);
		await toOffers();
		selectDiscount();
		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));

		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toBe(failure.message);
		// Rollback: the pre-accept subscription is restored, offers stay usable.
		expect(field("Discount")).toBe("0%");
		expect(screen.getByLabelText("Pause for 30 days")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
		expect(readSubscription).not.toHaveBeenCalled();
	});

	it("reuses the SAME Idempotency-Key when retrying a failed accept", async () => {
		vi.mocked(acceptOffer)
			.mockRejectedValueOnce(new ApiError(500, "request failed (500)"))
			.mockResolvedValue(acceptResult);
		await toOffers();
		selectDiscount();
		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));
		await screen.findByRole("alert");

		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByText("Offer applied");

		const calls = vi.mocked(acceptOffer).mock.calls;
		expect(calls).toHaveLength(2);
		expect(calls[0]?.[3]).toBeTruthy();
		expect(calls[1]?.[3]).toBe(calls[0]?.[3]);
		expect(calls[1]?.[2]).toBe("offer-discount-m1");
	});

	it("starts a NEW operation (new key) when a different offer is accepted", async () => {
		vi.mocked(acceptOffer)
			.mockRejectedValueOnce(new ApiError(409, "request failed (409)"))
			.mockResolvedValue(acceptResult);
		await toOffers();
		selectDiscount();
		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));
		await screen.findByRole("alert");

		fireEvent.click(screen.getByLabelText("Pause for 30 days"));
		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));
		await screen.findByText("Offer applied");

		const calls = vi.mocked(acceptOffer).mock.calls;
		expect(calls).toHaveLength(2);
		expect(calls[1]?.[3]).not.toBe(calls[0]?.[3]);
		expect(calls[1]?.[2]).toBe("offer-pause-m1");
	});

	it("confirm renders the cancelled state from the server response", async () => {
		vi.mocked(acceptOffer).mockResolvedValue(acceptResult);
		await toOffers();
		selectDiscount();
		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));
		await screen.findByText("Offer applied");

		fireEvent.click(
			screen.getByRole("button", { name: "Confirm cancellation" }),
		);
		await screen.findByText("Your subscription is cancelled.");
		expect(field("Status")).toBe("cancelled");
		expect(screen.getByRole("status").textContent).toBe(
			"Subscription cancelled",
		);
		expect(confirmCancellation).toHaveBeenCalledWith("dev-token", "att-1");
	});

	it("confirm is reachable without accepting an offer", async () => {
		await toOffers();
		fireEvent.click(
			screen.getByRole("button", { name: "Confirm cancellation" }),
		);
		await screen.findByText("Your subscription is cancelled.");
		expect(acceptOffer).not.toHaveBeenCalled();
		expect(field("Status")).toBe("cancelled");
	});

	it("a failed confirm keeps the accepted state and shows the error", async () => {
		vi.mocked(acceptOffer).mockResolvedValue(acceptResult);
		vi.mocked(confirmCancellation).mockRejectedValue(
			new ApiError(409, "request failed (409)"),
		);
		await toOffers();
		selectDiscount();
		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));
		await screen.findByText("Offer applied");

		fireEvent.click(
			screen.getByRole("button", { name: "Confirm cancellation" }),
		);
		expect((await screen.findByRole("alert")).textContent).toBe(
			"request failed (409)",
		);
		expect(field("Discount")).toBe("20%");
		expect(
			screen.getByRole("button", { name: "Confirm cancellation" }),
		).toBeTruthy();
	});

	it("a failed reconcile keeps the applied effect and warns (no false rollback)", async () => {
		vi.mocked(acceptOffer).mockResolvedValue(acceptResult);
		vi.mocked(readSubscription).mockRejectedValue(new Error("network down"));
		await toOffers();
		selectDiscount();
		fireEvent.click(screen.getByRole("button", { name: "Accept offer" }));

		await screen.findByText("Offer applied");
		expect(field("Discount")).toBe("20%");
		expect(screen.getByRole("alert").textContent).toBe(
			"offer applied, but refreshing the subscription failed",
		);
	});
});
