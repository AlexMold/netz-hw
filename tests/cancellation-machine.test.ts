import { createActor } from "xstate";
import { describe, expect, it } from "vitest";
import {
  type CancellationEvent,
  applyEvent,
  cancellationMachine,
} from "../src/domain/cancellation-machine";

// Stateless validation — the exact pattern the backend uses against the
// persisted attempt status (D022).
function next(state: string, event: CancellationEvent) {
  return applyEvent(state, event);
}

describe("cancellation machine (D022, shared config)", () => {
  it("started: OFFERS_LOADED -> offers_presented", () => {
    expect(next("started", { type: "OFFERS_LOADED" }).value).toBe("offers_presented");
  });

  it("started: ACCEPT with offerId -> offer_accepted (backend path)", () => {
    const s = next("started", { type: "ACCEPT", offerId: "o-disc" });
    expect(s.value).toBe("offer_accepted");
    expect(s.context.selectedOfferId).toBe("o-disc");
  });

  it("ACCEPT without a valid offerId is rejected by the guard", () => {
    expect(next("started", { type: "ACCEPT", offerId: "" }).value).toBe("started");
    expect(next("offers_presented", { type: "ACCEPT", offerId: "" }).value).toBe("offers_presented");
  });

  it("offers_presented: ACCEPT_FAILURE stays, records the error", () => {
    const s = next("offers_presented", { type: "ACCEPT_FAILURE", message: "network" });
    expect(s.value).toBe("offers_presented");
    expect(s.context.error).toBe("network");
  });

  it("CONFIRM reaches confirmed from started, offers_presented, offer_accepted", () => {
    for (const state of ["started", "offers_presented", "offer_accepted"]) {
      expect(next(state, { type: "CONFIRM" }).value).toBe("confirmed");
    }
  });

  it("ABANDON reaches abandoned from started and offers_presented only", () => {
    expect(next("started", { type: "ABANDON" }).value).toBe("abandoned");
    expect(next("offers_presented", { type: "ABANDON" }).value).toBe("abandoned");
    expect(next("offer_accepted", { type: "ABANDON" }).value).toBe("offer_accepted");
  });

  it("offer_accepted: only CONFIRM moves; ACCEPT/ABANDON are unhandled", () => {
    expect(next("offer_accepted", { type: "ACCEPT", offerId: "x" }).value).toBe("offer_accepted");
    expect(next("offer_accepted", { type: "OFFERS_LOADED" }).value).toBe("offer_accepted");
  });

  it("final states ignore every event", () => {
    for (const state of ["confirmed", "abandoned"]) {
      for (const event of [
        { type: "OFFERS_LOADED" },
        { type: "ACCEPT", offerId: "x" },
        { type: "CONFIRM" },
        { type: "ABANDON" },
      ] as const) {
        expect(next(state, event).value).toBe(state);
      }
    }
  });

  it("actor flow: start -> offers -> accept -> confirm reaches done", () => {
    const actor = createActor(cancellationMachine).start();
    actor.send({ type: "OFFERS_LOADED" });
    actor.send({ type: "ACCEPT", offerId: "o-disc" });
    actor.send({ type: "CONFIRM" });
    const snap = actor.getSnapshot();
    expect(snap.value).toBe("confirmed");
    expect(snap.status).toBe("done");
    expect(snap.context.selectedOfferId).toBe("o-disc");
    actor.stop();
  });
});
