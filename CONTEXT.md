# CONTEXT — Ubiquitous Language

Glossary only. No implementation details live here.

## Parties

- **Merchant**: a business tenant on the platform. The isolation boundary —
  every piece of data belongs to exactly one merchant. Not a "user".
- **Subscriber**: a customer of a merchant who holds a subscription. Distinct
  from the merchant and from platform users.

## Catalog

- **Plan**: a subscription tariff a merchant offers (price, billing interval).
- **Offer**: a cancellation-save incentive shown to a subscriber. Belongs to a
  merchant's catalog. Three kinds:
  - **Pause**: temporarily suspend the subscription for a fixed duration.
  - **Downgrade**: move the subscription to a cheaper plan.
  - **Discount**: reduce the price for a limited number of billing cycles.

## Lifecycle

- **Subscription**: a subscriber's arrangement on a plan. States: active,
  paused, cancelled.
- **Order**: a payment record belonging to a merchant. Read-only in this slice.
- **Cancellation Attempt**: one run of the cancellation-save flow for a
  subscription. States: started, then exactly one of offer_accepted,
  confirmed, abandoned. A subscription may have many attempts over time.
- **Eligibility**: the rules deciding which offers a subscriber may see and
  accept right now. Domain logic, never stored data.
- **Outcome**: the recorded result of an accepted offer — what was actually
  applied. Replayed unchanged when the same operation is retried.
