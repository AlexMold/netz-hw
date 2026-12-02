import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

// One end-to-end flow: start → accept the discount offer → confirm, with the
// persisted outcome asserted through the API, not only through UI text.
// Runs against the compose stack (see playwright.config.ts webServer).
//
// Fixture limitation (ship test-F4, D032): this spec mutates ONE shared dev
// row (sub-1) and resets it in beforeAll. Two concurrent runs against one
// stack interfere — run one at a time. Isolated fixtures would be the
// production-grade answer.

const SUBSCRIPTION_ID = "sub-1";

test.beforeAll(() => {
	// Dev-stack fixture reset (D032): accept + confirm mutate the seeded
	// subscription, so every run starts from the seeded state. Production
	// tests would use isolated data instead of resetting a shared demo row.
	execFileSync(
		"docker",
		[
			"compose",
			"exec",
			"-T",
			"db",
			"psql",
			"-U",
			"postgres",
			"-d",
			"zenith",
			"-c",
			"DELETE FROM cancellation_attempts; UPDATE subscriptions SET status='active', discount_percent=0, paused_until=NULL WHERE id='sub-1';",
		],
		{ stdio: "inherit" },
	);
});

test("start → accept discount → confirm, persisted outcome verified via API", async ({
	page,
	request,
}) => {
	// Same dev-token bootstrap the page uses (D028); scope stays server-side.
	const tokenResponse = await request.get("/dev-token.json");
	expect(tokenResponse.ok()).toBeTruthy();
	expect(tokenResponse.headers()["cache-control"]).toBe("no-store");
	const { token } = (await tokenResponse.json()) as { token: string };
	const auth = { Authorization: `Bearer ${token}` };

	// Cache policy (D039): the document revalidates, hashed assets are immutable.
	const assetCacheHeaders: string[] = [];
	page.on("response", (response) => {
		if (new URL(response.url()).pathname.startsWith("/assets/")) {
			assetCacheHeaders.push(response.headers()["cache-control"] ?? "");
		}
	});

	const document = await page.goto("/");
	expect(document?.headers()["cache-control"]).toBe("no-cache");
	await page.getByRole("button", { name: "Cancel subscription" }).click();

	const discount = page.getByLabel("20% off for 1 billing cycle(s)");
	await expect(discount).toBeVisible();
	await discount.check();
	await page.getByRole("button", { name: "Accept offer" }).click();
	await expect(page.getByRole("status")).toHaveText("Offer applied");
	await expect(page.getByText("20%", { exact: true })).toBeVisible();

	expect(assetCacheHeaders.length).toBeGreaterThan(0);
	for (const header of assetCacheHeaders) {
		expect(header).toBe("public, max-age=31536000, immutable");
	}

	// Persisted effect, read back from the API through the same origin.
	const afterAccept = await request.get(
		`/v1/subscriptions/${SUBSCRIPTION_ID}`,
		{ headers: auth },
	);
	expect(afterAccept.status()).toBe(200);
	const accepted = (await afterAccept.json()) as {
		subscription: { status: string; discount_percent: number };
	};
	expect(accepted.subscription.discount_percent).toBe(20);
	expect(accepted.subscription.status).toBe("active");

	await page.getByRole("button", { name: "Confirm cancellation" }).click();
	await expect(
		page.getByText("Your subscription is cancelled."),
	).toBeVisible();

	const afterConfirm = await request.get(
		`/v1/subscriptions/${SUBSCRIPTION_ID}`,
		{ headers: auth },
	);
	expect(afterConfirm.status()).toBe(200);
	const confirmed = (await afterConfirm.json()) as {
		subscription: { status: string; discount_percent: number };
	};
	expect(confirmed.subscription.status).toBe("cancelled");
	// The accepted offer survives confirmation: both effects persisted.
	expect(confirmed.subscription.discount_percent).toBe(20);
});
