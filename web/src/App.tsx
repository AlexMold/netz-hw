import { useActor } from "@xstate/react";
import { useEffect, useState } from "react";
import { cancellationMachine } from "../../src/domain/cancellation-machine";

// Seeded demo subscription (db/seed.sql). The id is only a path parameter:
// merchant+subscriber scope comes from the verified token server-side (D025).
const SUBSCRIPTION_ID = "sub-1";

interface Subscription {
	id: string;
	plan_id: string;
	status: string;
	current_period_end: string;
	paused_until: string | null;
	discount_percent: number | null;
}

type View =
	| { state: "loading" }
	| { state: "error"; message: string }
	| { state: "ready"; subscription: Subscription };

async function loadSubscription(): Promise<Subscription> {
	// Dev-only token bootstrap (D028): a one-shot compose service mints this
	// file. Production would use a real login/session, never a served token.
	const tokenRes = await fetch("/dev-token.json");
	if (!tokenRes.ok) throw new Error("dev token unavailable");
	const { token } = (await tokenRes.json()) as { token: string };

	const res = await fetch(`/v1/subscriptions/${SUBSCRIPTION_ID}`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!res.ok) throw new Error(`subscription request failed (${res.status})`);
	const body = (await res.json()) as { subscription: Subscription };
	return body.subscription;
}

export default function App() {
	const [view, setView] = useState<View>({ state: "loading" });
	// Shared lifecycle config (D013/D022/D026). The UI wrapper machine and the
	// flow actions land with the next task; this is the same actor they wrap.
	const [flow] = useActor(cancellationMachine);

	useEffect(() => {
		let active = true;
		loadSubscription().then(
			(subscription) => {
				if (active) setView({ state: "ready", subscription });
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
					<dd>{view.subscription.paused_until?.slice(0, 10) ?? "not paused"}</dd>
				</dl>
			)}
			<p>Cancellation flow state: {String(flow.value)}</p>
		</main>
	);
}
