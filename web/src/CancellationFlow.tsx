import { useMachine } from "@xstate/react";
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

	return (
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

			{(state.matches("starting") ||
				state.matches({ active: "loadingOffers" })) && (
				<p role="status">Loading…</p>
			)}

			{state.matches("error") && (
				<>
					<p role="alert">{state.context.error}</p>
					<button type="button" onClick={() => send({ type: "RETRY" })}>
						Try again
					</button>
				</>
			)}

			{state.matches({ active: "selecting" }) && (
				<fieldset>
					<legend>Available offers</legend>
					{state.context.offers.length === 0 && (
						<p>No offers are available for this subscription.</p>
					)}
					{/* Native radios: arrow-key navigation and labeling come from the
					    platform, no custom keyboard handler to get wrong. */}
					{state.context.offers.map((offer) => (
						<div key={offer.id}>
							<input
								type="radio"
								id={`offer-${offer.id}`}
								name="offer"
								value={offer.id}
								checked={state.context.selectedOfferId === offer.id}
								onChange={() =>
									send({ type: "SELECT_OFFER", offerId: offer.id })
								}
							/>
							<label htmlFor={`offer-${offer.id}`}>{offerLabel(offer)}</label>
						</div>
					))}
				</fieldset>
			)}
		</section>
	);
}
