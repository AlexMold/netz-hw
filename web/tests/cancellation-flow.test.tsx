import {
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CancellationFlow } from "../src/CancellationFlow";
import { type Subscription, fetchOffers, startCancellation } from "../src/api";

vi.mock("../src/api", () => ({
	startCancellation: vi.fn(),
	fetchOffers: vi.fn(),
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
		id: "offer-downgrade-m1",
		type: "downgrade" as const,
		params: { target_plan_id: "p-1-basic" },
		priority: 2,
	},
	{
		id: "offer-discount-m1",
		type: "discount" as const,
		params: { percent: 20, cycles: 1 },
		priority: 3,
	},
];

function renderFlow() {
	return render(
		<CancellationFlow token="dev-token" subscription={subscription} />,
	);
}

describe("CancellationFlow (task 12)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(startCancellation).mockResolvedValue({ attempt, subscription });
		vi.mocked(fetchOffers).mockResolvedValue({ offers });
	});

	afterEach(cleanup);

	it("cancel button shows loading, then the labeled offer list", async () => {
		renderFlow();
		fireEvent.click(screen.getByRole("button", { name: "Cancel subscription" }));
		expect(screen.getByRole("status").textContent).toBe("Starting cancellation…");

		await screen.findByLabelText("Pause for 30 days");
		expect(screen.getByLabelText("Switch to a smaller plan (p-1-basic)")).toBeTruthy();
		expect(screen.getByLabelText("20% off for 1 billing cycle(s)")).toBeTruthy();
		// One native radio group: arrow-key navigation comes from the platform.
		const radios = screen.getAllByRole("radio");
		expect(radios).toHaveLength(3);
		expect(new Set(radios.map((r) => r.getAttribute("name")))).toEqual(
			new Set(["offer"]),
		);
		expect(startCancellation).toHaveBeenCalledWith("dev-token", "sub-1");
		expect(fetchOffers).toHaveBeenCalledWith("dev-token", "att-1");
	});

	it("selecting an offer checks exactly that radio", async () => {
		renderFlow();
		fireEvent.click(screen.getByRole("button", { name: "Cancel subscription" }));
		const discount = await screen.findByLabelText("20% off for 1 billing cycle(s)");
		fireEvent.click(discount);
		expect((discount as HTMLInputElement).checked).toBe(true);
		expect(
			(screen.getByLabelText("Pause for 30 days") as HTMLInputElement).checked,
		).toBe(false);
	});

	it("start failure renders an error and a working retry path", async () => {
		vi.mocked(startCancellation).mockRejectedValueOnce(
			new Error("request failed (500)"),
		);
		renderFlow();
		fireEvent.click(screen.getByRole("button", { name: "Cancel subscription" }));

		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toBe("request failed (500)");

		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByLabelText("Pause for 30 days");
		expect(startCancellation).toHaveBeenCalledTimes(2);
	});

	it("an empty eligible set renders an explicit empty state", async () => {
		vi.mocked(fetchOffers).mockResolvedValue({ offers: [] });
		renderFlow();
		fireEvent.click(screen.getByRole("button", { name: "Cancel subscription" }));
		expect(
			await screen.findByText("No offers are available for this subscription."),
		).toBeTruthy();
	});
});
