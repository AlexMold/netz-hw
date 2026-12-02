import { useEffect, useState } from "react";
import { CancellationFlow } from "./CancellationFlow";
import { type Subscription, readSubscription } from "./api";

// Seeded demo subscription (db/seed.sql). The id is only a path parameter:
// merchant+subscriber scope comes from the verified token server-side (D025).
const SUBSCRIPTION_ID = "sub-1";

type View =
	| { state: "loading" }
	| { state: "error"; message: string }
	| { state: "ready"; token: string; subscription: Subscription };

// Dev-only token bootstrap (D028): a one-shot compose service mints this file.
// Production would use a real login/session, never a served token.
async function loadDevToken(): Promise<string> {
	const res = await fetch("/dev-token.json");
	if (!res.ok) throw new Error("dev token unavailable");
	const { token } = (await res.json()) as { token: string };
	return token;
}

export default function App() {
	const [view, setView] = useState<View>({ state: "loading" });

	useEffect(() => {
		let active = true;
		(async () => {
			const token = await loadDevToken();
			const { subscription } = await readSubscription(token, SUBSCRIPTION_ID);
			return { token, subscription };
		})().then(
			(ready) => {
				if (active) setView({ state: "ready", ...ready });
			},
			(err: unknown) => {
				if (!active) return;
				setView({
					state: "error",
					message: err instanceof Error ? err.message : "request failed",
				});
			},
		);
		return () => {
			active = false;
		};
	}, []);

	return (
		<main>
			<h1>Your subscription</h1>
			{view.state === "loading" && <p role="status">Loading subscription…</p>}
			{view.state === "error" && <p role="alert">{view.message}</p>}
			{view.state === "ready" && (
				<>
					<dl>
						<dt>Plan</dt>
						<dd>{view.subscription.plan_id}</dd>
						<dt>Status</dt>
						<dd>{view.subscription.status}</dd>
						<dt>Current period ends</dt>
						<dd>{view.subscription.current_period_end.slice(0, 10)}</dd>
						<dt>Discount</dt>
						<dd>{view.subscription.discount_percent ?? 0}%</dd>
						<dt>Paused until</dt>
						<dd>
							{view.subscription.paused_until?.slice(0, 10) ?? "not paused"}
						</dd>
					</dl>
					<CancellationFlow
						token={view.token}
						subscription={view.subscription}
					/>
				</>
			)}
		</main>
	);
}
