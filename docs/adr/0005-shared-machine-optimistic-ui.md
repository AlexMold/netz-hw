# 0005. One shared lifecycle machine, UI wrapper, optimistic accept

Date: 2026-12-02

## Context

The cancellation flow has a lifecycle (started → offers presented →
offer accepted → confirmed / abandoned) that both the API and the React
UI must respect. Two independent state models drift: the UI can show a
step the server rejects, or the server can accept a transition the UI
never intended. The UI also needs states the domain must not know about
(loading, error, selecting) and must feel instant when an offer is
accepted.

## Decision

One isomorphic XState v5 config in `src/domain/cancellation-machine.ts`
(D013, D022, D029, D030):

- **Backend** validates transitions statelessly against the persisted
  attempt status (`applyEvent` rehydrates a snapshot, applies one event,
  reports the next state). `offers_presented` is transient and never
  persisted.
- **Frontend** runs the SAME config as a child actor inside a parent UI
  machine that owns only UI states. The parent mirrors the child's state
  via `onSnapshot` and forwards domain events with `sendTo`. The shared
  config is consumed unchanged — no duplicated lifecycle, no domain edit
  for the UI.
- **Domain events are forwarded only after the server confirms them**
  (ACCEPT/CONFIRM on 200, ACCEPT_FAILURE on error). The config has no
  ACCEPT_FAILURE exit from `offer_accepted`, so an optimistic ACCEPT
  could not be undone; optimism therefore lives in the UI only.
- **Optimistic accept**: the UI projects the offer effect immediately,
  keeps a pre-accept snapshot for rollback on 409/500/network, and
  re-reads the subscription after a 200 so the rendered state is server
  truth. A failed reconcile keeps the applied effect and warns instead of
  rolling back a persisted change. The Idempotency-Key is generated once
  per logical operation and reused on retry (ADR 0003).

## Consequences

- Easier: backend/frontend state drift is impossible by construction;
  the lifecycle is unit-testable without a DOM or a DB; the UI stays
  responsive with an honest rollback path.
- Harder: an xstate dependency and a wrapper layer; the effect projection
  exists in the client too (documented and tested, server authoritative).
  The shared config's event list is narrower than early decision text
  suggested — there is no START event; the API creates the attempt
  (D035).
- Watch: any new domain event must be forwarded post-confirmation, or the
  child can enter a state the server never persisted. A new UI state
  belongs in the wrapper, never in the shared config.
