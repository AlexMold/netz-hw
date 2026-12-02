// UI wrapper machine (D022/D029). UI-only states live here; the SHARED domain
// config runs as a child actor and stays the authoritative lifecycle — this
// file never re-implements a domain transition, it observes and forwards.
import { assign, fromPromise, sendTo, setup } from "xstate";
import { cancellationMachine } from "../../src/domain/cancellation-machine";
import {
	type Attempt,
	type Offer,
	type Subscription,
	fetchOffers,
	startCancellation,
} from "./api";

export interface FlowContext {
	token: string;
	subscriptionId: string;
	subscription: Subscription | null;
	attempt: Attempt | null;
	offers: Offer[];
	selectedOfferId: string | null;
	error: string | null;
	// Mirrored from the child snapshot (onSnapshot below).
	flowState: string;
}

export type FlowEvent =
	| { type: "START" }
	| { type: "RETRY" }
	| { type: "SELECT_OFFER"; offerId: string };

export interface FlowInput {
	token: string;
	subscription: Subscription;
}

function message(err: unknown): string {
	return err instanceof Error ? err.message : "request failed";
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
	},
	guards: {
		hasAttempt: ({ context }) => context.attempt !== null,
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
							actions: assign({
								selectedOfferId: ({ event }) => event.offerId,
							}),
						},
					},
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
