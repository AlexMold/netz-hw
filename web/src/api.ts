// Typed client for the cancellation API (D025). Scope is never sent from
// here: the server derives merchant+subscriber from the verified token, and
// a client-supplied id can only ever name a row inside that scope.

export interface Subscription {
	id: string;
	plan_id: string;
	status: "active" | "paused" | "cancelled";
	current_period_start: string;
	current_period_end: string;
	paused_until: string | null;
	discount_percent: number | null;
}

export interface Offer {
	id: string;
	type: "pause" | "downgrade" | "discount";
	params: {
		days?: number;
		target_plan_id?: string;
		percent?: number;
		cycles?: number;
	};
	priority: number;
}

export interface Attempt {
	id: string;
	subscription_id: string;
	status: "started" | "offer_accepted" | "confirmed" | "abandoned";
}

// Carries the HTTP status so the UI can distinguish a conflict (409) from a
// transport failure; messages stay generic, matching the server contract.
export class ApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

async function request<T>(
	token: string,
	path: string,
	init?: RequestInit,
): Promise<T> {
	const res = await fetch(path, {
		...init,
		headers: {
			Authorization: `Bearer ${token}`,
			...(init?.headers as Record<string, string> | undefined),
		},
	});
	if (!res.ok) throw new ApiError(res.status, `request failed (${res.status})`);
	return (await res.json()) as T;
}

export function readSubscription(
	token: string,
	id: string,
): Promise<{ subscription: Subscription }> {
	return request(token, `/v1/subscriptions/${id}`);
}

export function startCancellation(
	token: string,
	subscriptionId: string,
): Promise<{ attempt: Attempt; subscription: Subscription }> {
	return request(token, `/v1/subscriptions/${subscriptionId}/cancellation`, {
		method: "POST",
	});
}

export function fetchOffers(
	token: string,
	attemptId: string,
): Promise<{ offers: Offer[] }> {
	return request(token, `/v1/cancellation-attempts/${attemptId}/offers`);
}
