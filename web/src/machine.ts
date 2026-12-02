// UI wrapper machine (D022/D029). UI-only states live here; the SHARED domain
// config runs as a child actor and stays the authoritative lifecycle — this
// file never re-implements a domain transition, it observes and forwards.
import { assign, fromPromise, sendTo, setup } from "xstate";
import { cancellationMachine } from "../../src/domain/cancellation-machine";
import {
	type Attempt,
	type Offer,
	type Subscription,
	acceptOffer,
	confirmCancellation,
	fetchOffers,
	readSubscription,
	startCancellation,
} from "./api";

export interface FlowContext {
	token: string;
	subscriptionId: string;
	subscription: Subscription;
	attempt: Attempt | null;
	offers: Offer[];
	selectedOfferId: string | null;
	error: string | null;
	// Mirrored from the child snapshot (onSnapshot below).
	flowState: string;
	// Optimistic accept (D030): rollback snapshot + one key per operation.
	preAcceptSubscription: Subscription | null;
	idempotencyKey: string | null;
}

export type FlowEvent =
	| { type: "START" }
	| { type: "RETRY" }
	| { type: "SELECT_OFFER"; offerId: string }
	| { type: "ACCEPT" }
	| { type: "RETRY_ACCEPT" }
	| { type: "CONFIRM" };

export interface FlowInput {
	token: string;
	subscription: Subscription;
}

const DAY_MS = 24 * 3600 * 1000;

// UI-only projection of the offer effect for the optimistic render (D030).
// It mirrors the service effect (src/services/cancellation.ts) but is NOT
// authoritative: after a 200 the subscription is re-read from the server.
// paused_until is approximate here (client clock) until that reconcile.
export function projectOffer(
	subscription: Subscription,
	offer: Offer,
): Subscription {
	switch (offer.type) {
		case "pause":
			return {
				...subscription,
				status: "paused",
				paused_until: new Date(
					Date.now() + (offer.params.days ?? 0) * DAY_MS,
				).toISOString(),
			};
		case "downgrade":
			return {
				...subscription,
				plan_id: offer.params.target_plan_id ?? subscription.plan_id,
			};
		case "discount":
			return {
				...subscription,
				discount_percent: offer.params.percent ?? 0,
			};
	}
}

function message(err: unknown): string {
	return err instanceof Error ? err.message : "request failed";
}

function selectedOffer(context: FlowContext): Offer | undefined {
	return context.offers.find((o) => o.id === context.selectedOfferId);
}

// Optimistic render + rollback snapshot. `freshKey` distinguishes a new
// logical operation from a retry of the same one (D020/D030). Pure so the
// projection is testable without an actor.
function acceptProjection(context: FlowContext, freshKey: boolean) {
	const offer = selectedOffer(context);
	return {
		preAcceptSubscription: context.subscription,
		subscription: offer
			? projectOffer(context.subscription, offer)
			: context.subscription,
		idempotencyKey:
			freshKey || context.idempotencyKey === null
				? crypto.randomUUID()
				: context.idempotencyKey,
		error: null,
	};
}

export const flowMachine = setup({
	types: {} as {
		context: FlowContext;
		events: FlowEvent;
		input: FlowInput;
	},
	actors: {
		// The shared domain config, registered unchanged (D029).
		cancellation: cancellationMachine,
		start: fromPromise(
			async ({ input }: { input: { token: string; subscriptionId: string } }) =>
				startCancellation(input.token, input.subscriptionId),
		),
		loadOffers: fromPromise(
			async ({ input }: { input: { token: string; attemptId: string } }) =>
				fetchOffers(input.token, input.attemptId),
		),
		accept: fromPromise(
			async ({
				input,
			}: {
				input: {
					token: string;
					attemptId: string;
					offerId: string;
					key: string;
				};
			}) => acceptOffer(input.token, input.attemptId, input.offerId, input.key),
		),
		reconcile: fromPromise(
			async ({ input }: { input: { token: string; subscriptionId: string } }) =>
				readSubscription(input.token, input.subscriptionId),
		),
		confirm: fromPromise(
			async ({ input }: { input: { token: string; attemptId: string } }) =>
				confirmCancellation(input.token, input.attemptId),
		),
	},
	guards: {
		hasAttempt: ({ context }) => context.attempt !== null,
		hasOffer: ({ context }) =>
			context.offers.some((o) => o.id === context.selectedOfferId),
		canRetryAccept: ({ context }) =>
			context.idempotencyKey !== null &&
			context.offers.some((o) => o.id === context.selectedOfferId),
		offerAccepted: ({ context }) => context.attempt?.status === "offer_accepted",
	},
}).createMachine({
	id: "flow",
	context: ({ input }) => ({
		token: input.token,
		subscriptionId: input.subscription.id,
		subscription: input.subscription,
		attempt: null,
		offers: [],
		selectedOfferId: null,
		error: null,
		flowState: "started",
		preAcceptSubscription: null,
		idempotencyKey: null,
	}),
	initial: "idle",
	states: {
		idle: {
			on: { START: "starting" },
		},
		starting: {
			invoke: {
				src: "start",
				input: ({ context }) => ({
					token: context.token,
					subscriptionId: context.subscriptionId,
				}),
				onDone: {
					target: "active",
					actions: assign({
						attempt: ({ event }) => event.output.attempt,
						subscription: ({ event }) => event.output.subscription,
						error: null,
					}),
				},
				onError: {
					target: "error",
					actions: assign({ error: ({ event }) => message(event.error) }),
				},
			},
		},
		active: {
			// The shared lifecycle (D013/D022) as a child actor. Its state value
			// is mirrored for rendering; domain events are forwarded with sendTo.
			invoke: {
				id: "cancellation",
				src: "cancellation",
				onSnapshot: {
					actions: assign({
						flowState: ({ event }) => String(event.snapshot.value),
					}),
				},
			},
			initial: "loadingOffers",
			states: {
				loadingOffers: {
					invoke: {
						src: "loadOffers",
						input: ({ context }) => ({
							token: context.token,
							attemptId: context.attempt?.id ?? "",
						}),
						onDone: {
							target: "selecting",
							actions: [
								assign({
									offers: ({ event }) => event.output.offers,
									error: null,
								}),
								// Read succeeded: advance the SHARED lifecycle.
								sendTo("cancellation", { type: "OFFERS_LOADED" }),
							],
						},
						onError: {
							target: "#flow.error",
							actions: assign({ error: ({ event }) => message(event.error) }),
						},
					},
				},
				selecting: {
					on: {
						SELECT_OFFER: {
							// A different offer is a different logical operation:
							// drop the previous key and error (D020/D030).
							actions: assign({
								selectedOfferId: ({ event }) => event.offerId,
								idempotencyKey: null,
								error: null,
							}),
						},
						ACCEPT: {
							guard: "hasOffer",
							target: "accepting",
							// Optimistic render only: the shared lifecycle moves when the
							// server confirms (D030), never on a client guess.
							actions: assign(({ context }) => acceptProjection(context, true)),
						},
						RETRY_ACCEPT: {
							guard: "canRetryAccept",
							target: "accepting",
							// Same operation, same key (D020).
							actions: assign(({ context }) => acceptProjection(context, false)),
						},
						CONFIRM: "confirming",
					},
				},
				accepting: {
					invoke: {
						src: "accept",
						input: ({ context }) => ({
							token: context.token,
							attemptId: context.attempt?.id ?? "",
							offerId: context.selectedOfferId ?? "",
							key: context.idempotencyKey ?? "",
						}),
						onDone: {
							target: "reconciling",
							actions: [
								assign({ attempt: ({ event }) => event.output.attempt }),
								// Server confirmed: now the SHARED lifecycle advances.
								sendTo("cancellation", ({ context }) => ({
									type: "ACCEPT",
									offerId: context.selectedOfferId ?? "",
								})),
							],
						},
						onError: {
							// Rollback (D030): restore the pre-accept snapshot. The shared
							// child never left offers_presented, so ACCEPT_FAILURE only
							// records the error there. The key stays in context so a retry
							// replays the same operation.
							target: "selecting",
							actions: [
								assign({
									subscription: ({ context }) =>
										context.preAcceptSubscription ?? context.subscription,
									error: ({ event }) => message(event.error),
								}),
								sendTo("cancellation", ({ context }) => ({
									type: "ACCEPT_FAILURE",
									message: context.error ?? "request failed",
								})),
							],
						},
					},
				},
				reconciling: {
					invoke: {
						src: "reconcile",
						input: ({ context }) => ({
							token: context.token,
							subscriptionId: context.subscriptionId,
						}),
						onDone: {
							target: "accepted",
							actions: assign({
								subscription: ({ event }) => event.output.subscription,
								preAcceptSubscription: null,
								error: null,
							}),
						},
						onError: {
							// The accept DID apply: keep the projection and warn instead
							// of rolling back to a state the server no longer has.
							target: "accepted",
							actions: assign({
								error: () =>
									"offer applied, but refreshing the subscription failed",
							}),
						},
					},
				},
				accepted: {
					on: { CONFIRM: "confirming" },
				},
				confirming: {
					invoke: {
						src: "confirm",
						input: ({ context }) => ({
							token: context.token,
							attemptId: context.attempt?.id ?? "",
						}),
						onDone: {
							target: "confirmed",
							actions: [
								assign({
									subscription: ({ event }) => event.output.subscription,
									attempt: ({ event }) => event.output.attempt,
									error: null,
								}),
								// Forwarded only after the server confirmed: CONFIRM is
								// final in the shared config, so it must not be optimistic.
								sendTo("cancellation", { type: "CONFIRM" }),
							],
						},
						onError: [
							{
								guard: "offerAccepted",
								target: "accepted",
								actions: assign({ error: ({ event }) => message(event.error) }),
							},
							{
								target: "selecting",
								actions: assign({ error: ({ event }) => message(event.error) }),
							},
						],
					},
				},
				confirmed: {
					// Final UI state; the shared child is final too.
				},
			},
		},
		error: {
			on: {
				// Retry the step that failed: offers when an attempt already
				// exists, otherwise the start call itself.
				RETRY: [
					{ guard: "hasAttempt", target: "active.loadingOffers" },
					{ target: "starting" },
				],
			},
		},
	},
});
