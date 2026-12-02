// Shared cancellation lifecycle machine (D013/D022) — ONE config for the
// backend and the frontend. Isomorphic: no Node/DOM imports.
//
// Backend: stateless validation via applyEvent(persistedStatus, event) —
// rehydrates a snapshot from the persisted state, applies one event, and
// reports the next state (xstate 5.33's raw transition needs an actorScope,
// so rehydration is the documented stateless pattern).
// `offers_presented` is a TRANSIENT state (fetching offers is a read, never
// persisted); the DB stores only started / offer_accepted / confirmed /
// abandoned.
// Frontend: a wrapper machine adds UI-only states (loading/error/selecting)
// around this config — HTTP concerns never leak in here.
import { assign, createActor, setup } from "xstate";

export type CancellationEvent =
  | { type: "OFFERS_LOADED" }
  | { type: "ACCEPT"; offerId: string }
  | { type: "ACCEPT_FAILURE"; message: string }
  | { type: "CONFIRM" }
  | { type: "ABANDON" };

export interface CancellationContext {
  attemptId: string | null;
  selectedOfferId: string | null;
  error: string | null;
}

export const cancellationMachine = setup({
  types: {} as {
    context: CancellationContext;
    events: CancellationEvent;
  },
  guards: {
    hasOffer: ({ event }) =>
      event.type === "ACCEPT" &&
      typeof event.offerId === "string" &&
      event.offerId.length > 0,
  },
  actions: {
    rememberOffer: assign({
      selectedOfferId: ({ event }) =>
        event.type === "ACCEPT" ? event.offerId : null,
      error: null,
    }),
    rememberError: assign({
      error: ({ event }) =>
        event.type === "ACCEPT_FAILURE" ? event.message : null,
    }),
  },
}).createMachine({
  id: "cancellation",
  initial: "started",
  context: { attemptId: null, selectedOfferId: null, error: null },
  states: {
    started: {
      on: {
        OFFERS_LOADED: "offers_presented",
        // Accept is legal from started too: the backend persists `started`
        // while offers were fetched via a read.
        ACCEPT: { target: "offer_accepted", guard: "hasOffer", actions: "rememberOffer" },
        CONFIRM: "confirmed",
        ABANDON: "abandoned",
      },
    },
    offers_presented: {
      on: {
        ACCEPT: { target: "offer_accepted", guard: "hasOffer", actions: "rememberOffer" },
        ACCEPT_FAILURE: { target: "offers_presented", actions: "rememberError" },
        CONFIRM: "confirmed",
        ABANDON: "abandoned",
      },
    },
    offer_accepted: {
      on: { CONFIRM: "confirmed" },
    },
    confirmed: { type: "final" },
    abandoned: { type: "final" },
  },
});

const INITIAL_CONTEXT: CancellationContext = {
  attemptId: null,
  selectedOfferId: null,
  error: null,
};

// Stateless one-event validation against a persisted state (backend use).
// changed=false means the event is illegal from that state (guard or no
// transition) — the caller rejects with 409.
export function applyEvent(
  persistedState: string,
  event: CancellationEvent,
  context: CancellationContext = INITIAL_CONTEXT,
): { value: string; context: CancellationContext; changed: boolean } {
  const snapshot = cancellationMachine.resolveState({
    value: persistedState,
    context,
  });
  const actor = createActor(cancellationMachine, { snapshot });
  actor.start();
  actor.send(event);
  const next = actor.getSnapshot();
  actor.stop();
  return {
    value: String(next.value),
    context: next.context,
    changed: String(next.value) !== persistedState,
  };
}
