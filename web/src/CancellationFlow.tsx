import { useMachine } from "@xstate/react";
import { useEffect, useRef } from "react";
import type { SnapshotFrom } from "xstate";
import type { Offer, Subscription } from "./api";
import { flowMachine } from "./machine";

// Catalog params are demo assumptions (D019); the label only reads them.
function offerLabel(offer: Offer): string {
	switch (offer.type) {
		case "pause":
			return `Pause for ${offer.params.days ?? 0} days`;
		case "downgrade":
			return `Switch to a smaller plan (${offer.params.target_plan_id ?? "unknown"})`;
		case "discount":
			return `${offer.params.percent ?? 0}% off for ${offer.params.cycles ?? 1} billing cycle(s)`;
	}
}

// One always-mounted polite live region: screen readers announce step changes
// without the region itself being re-created (task 13, a11y pass in task 14).
function statusText(state: SnapshotFrom<typeof flowMachine>): string {
	if (state.matches("starting")) return "Starting cancellation…";
	if (state.matches({ active: "loadingOffers" })) return "Loading offers…";
	if (state.matches({ active: "accepting" })) return "Applying your offer…";
	if (state.matches({ active: "reconciling" }))
		return "Refreshing your subscription…";
	if (state.matches({ active: "confirming" }))
		return "Confirming cancellation…";
	if (state.matches({ active: "accepted" })) return "Offer applied";
	if (state.matches({ active: "confirmed" })) return "Subscription cancelled";
	if (state.matches({ active: "selecting" }))
		return state.context.offers.length > 0
			? "Offers available"
			: "No offers available";
	return "";
}

export function CancellationFlow({
	token,
	subscription,
}: {
	token: string;
	subscription: Subscription;
}) {
	const [state, send] = useMachine(flowMachine, {
		input: { token, subscription },
	});
	const { context } = state;
	const selecting = state.matches({ active: "selecting" });
	const retryableAccept = selecting && context.idempotencyKey !== null;

	// Focus management (task 14): land on the actionable control of the new
	// step, once per step change — never while the user is picking an offer.
	const step = state.matches("idle")
		? "idle"
		: state.matches("error")
			? "error"
			: selecting
				? "selecting"
				: state.matches({ active: "accepted" })
					? "accepted"
					: state.matches({ active: "confirmed" })
						? "confirmed"
						: "busy";
	const firstOfferRef = useRef<HTMLInputElement>(null);
	const retryRef = useRef<HTMLButtonElement>(null);
	const confirmRef = useRef<HTMLButtonElement>(null);
	const finalRef = useRef<HTMLParagraphElement>(null);
	const previousStep = useRef(step);

	useEffect(() => {
		if (previousStep.current === step) return;
		previousStep.current = step;
		if (step === "selecting") {
			// A failed accept lands on its retry, a fresh list on the first offer.
			(context.idempotencyKey !== null ? retryRef : firstOfferRef).current?.focus();
		} else if (step === "accepted") {
			confirmRef.current?.focus();
		} else if (step === "confirmed") {
			finalRef.current?.focus();
		} else if (step === "error") {
			retryRef.current?.focus();
		}
	}, [step, context.idempotencyKey]);

	return (
		<>
			{/* Rendered from machine context: optimistic projection first, then the
			    server reconcile (D030). One source of truth on screen. */}
			<dl>
				<dt>Plan</dt>
				<dd>{context.subscription.plan_id}</dd>
				<dt>Status</dt>
				<dd>{context.subscription.status}</dd>
				<dt>Current period ends</dt>
				<dd>{context.subscription.current_period_end.slice(0, 10)}</dd>
				<dt>Discount</dt>
				<dd>{context.subscription.discount_percent ?? 0}%</dd>
				<dt>Paused until</dt>
				<dd>
					{context.subscription.paused_until?.slice(0, 10) ?? "not paused"}
				</dd>
			</dl>

			<p role="status" aria-live="polite">
				{statusText(state)}
			</p>

			<section aria-labelledby="cancellation-heading">
				<h2 id="cancellation-heading">Cancel your subscription</h2>

				{state.matches("idle") && (
					<>
						<p>
							Cancelling ends your plan at the current period. Before you
							confirm, you can pick one of the alternatives below.
						</p>
						<button type="button" onClick={() => send({ type: "START" })}>
							Cancel subscription
						</button>
					</>
				)}

				{context.error !== null && <p role="alert">{context.error}</p>}

				{state.matches("error") && (
					<button
						type="button"
						ref={retryRef}
						onClick={() => send({ type: "RETRY" })}
					>
						Try again
					</button>
				)}

				{selecting && (
					<>
						<fieldset>
							<legend>Available offers</legend>
							{context.offers.length === 0 && (
								<p>No offers are available for this subscription.</p>
							)}
							{/* Native radios: arrow-key navigation and labeling come from
							    the platform, no custom keyboard handler to get wrong. */}
							{context.offers.map((offer, index) => (
								<div key={offer.id}>
									<input
										type="radio"
										ref={index === 0 ? firstOfferRef : undefined}
										id={`offer-${offer.id}`}
										name="offer"
										value={offer.id}
										checked={context.selectedOfferId === offer.id}
										onChange={() =>
											send({ type: "SELECT_OFFER", offerId: offer.id })
										}
									/>
									<label htmlFor={`offer-${offer.id}`}>
										{offerLabel(offer)}
									</label>
								</div>
							))}
						</fieldset>
						{retryableAccept ? (
							<button
								type="button"
								ref={retryRef}
								onClick={() => send({ type: "RETRY_ACCEPT" })}
							>
								Try again
							</button>
						) : (
							<button
								type="button"
								disabled={context.selectedOfferId === null}
								onClick={() => send({ type: "ACCEPT" })}
							>
								Accept offer
							</button>
						)}
						<button type="button" onClick={() => send({ type: "CONFIRM" })}>
							Confirm cancellation
						</button>
					</>
				)}

				{state.matches({ active: "accepted" }) && (
					<button
						type="button"
						ref={confirmRef}
						onClick={() => send({ type: "CONFIRM" })}
					>
						Confirm cancellation
					</button>
				)}

				{state.matches({ active: "confirmed" }) && (
					<p ref={finalRef} tabIndex={-1}>
						Your subscription is cancelled.
					</p>
				)}
			</section>
		</>
	);
}
