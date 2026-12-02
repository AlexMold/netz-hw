# PERF.md

Cancellation page: one Core Web Vital measured, bundle discipline, and one
caching decision. Full record: [docs/cwv-measurement.md](docs/cwv-measurement.md).

## Core Web Vital — LCP (lab)

Lighthouse **13.6.0** via `npx` (no repo dependency), headless Chrome
**158**, default mobile preset (412×823, DPR 1.75, simulated RTT 150 ms /
1638.4 kbps, 4× CPU slowdown), median of 3 runs per build, 2026-12-02
13:13–13:16 UTC.

| Build | Median LCP | Perf | A11y | CLS / TBT |
|---|---|---|---|---|
| uncompressed (before) | 2706 ms | 0.96 | 1.00 | 0 / 0 |
| gzipped (shipped) | **1806 ms** | 1.00 | 1.00 | 0 / 0 |

1806 ms is inside the "good" band (≤ 2500 ms) for this profile. Transfer
fell 271,550 → 99,357 B (Lighthouse `transferSize`, headers included;
`curl` body 271,294 → 99,033 B). The fix was four lines of nginx `gzip`.

**Limitation carried forward (D036, accepted):** lab-only against a
loopback stack, no field data. LCP here is bimodal — ~752 ms when the
bootstrap reads finish before first paint, ~1806 ms when they do not — and
the before/after was sequential, so the −900 ms is confounded with that
mode switch. The transfer-size reduction is the independently verified
part. Not re-measured; INP cannot be honestly measured in this lab pass.

## Bundle discipline

- Four runtime dependencies: `react`, `react-dom`, `xstate`,
  `@xstate/react`. No UI kit, no icon package, no web font, no images —
  the LCP element is text.
- One chunk. Route-level splitting is not earned at this size.
- Minimal hand-written CSS (focus visibility, checked contrast), no
  framework.
- gzip on text assets; Vite content-hashed filenames.
- Known cost: the dev-token bootstrap (D028) adds a serial round trip
  (`/dev-token.json` → subscription read) before content renders. A real
  session plus a preload or server-rendered summary would remove it.

## Caching decision (D039)

**Policy:** `/assets/` → `public, max-age=31536000, immutable`; the HTML
document (including the SPA fallback) → `no-cache`; `/dev-token.json` →
`no-store`.

**Why:** Vite content-hashes the assets, so a new build cannot reuse an
old URL — immutable caching is safe and repeat visits fetch zero asset
bytes. The document must revalidate: a cached `index.html` would reference
hashes a redeploy removed, which is a 404 on load, not a slow page.

**Evidence:** `curl -sI` on `/`, `/index.html`, the SPA fallback, a hashed
asset and `/dev-token.json`, plus E2E assertions on the real response
headers (table in the measurement doc). gzip unchanged.

**Tradeoff:** HTML costs one conditional request per navigation (304 when
unchanged) — chosen over a stale-document outage. A bad asset build is
fixed by a new hash, not by a cache purge.

## What we would ship next

RUM (`web-vitals`) and CrUX watching · Brotli or a higher `gzip_comp_level`
(not measured here) · preload/SSR summary to remove the bootstrap round
trip · route splitting when the app earns it.
