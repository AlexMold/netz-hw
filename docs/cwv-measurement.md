# Core Web Vital — LCP (Lighthouse lab)

One Core Web Vital measured on the cancellation page, as the change
requires. **Lab-only, measured locally.** There is no field data for this
demo (no CrUX entry, no RUM): the number below is a Lighthouse lab run
against the loopback compose stack, not a production user metric. That
limit is stated here, not hidden.

## What was measured

- Page: `/` of the `web` service — the cancellation page in its initial
  (idle) step: subscription summary plus the cancel entry point.
- Vital: **Largest Contentful Paint (LCP)**.
- LCP element: text — the idle-step paragraph inside the cancellation
  section (`div#root > main > section > p`). No images, no web fonts.
- Stack: `docker compose up --build -d` (db + api + web), all on one host,
  loopback ports. No competing load was applied deliberately; the host was
  not otherwise quiesced, which is a lab limitation.

## Conditions triple

**Tool / version**

- Lighthouse **13.6.0**, CLI via `npx -y lighthouse@13.6.0` (no repository
  dependency — D031).
- Browser: **Google Chrome 158.0.8127.89**, headless
  (`--headless=new`), reported by Lighthouse as
  `HeadlessChrome/158.0.0.0`.
- Categories: `performance,accessibility`. Channel: `cli`.

**Device / network profile** (Lighthouse default mobile preset)

- Form factor: `mobile`; screen emulation 412 × 823 CSS px, DPR 1.75
  (Moto G Power (2022) class; network UA `Android 11; moto g power (2022)`).
- Throttling method: `simulate` (a model, not a shaped network).
- Simulated network: RTT 150 ms, request latency 562.5 ms, throughput
  1638.4 kbps (download 1474.56 kbps, upload 675 kbps).
- CPU slowdown multiplier: 4×. Host benchmark index: 4193.5.

**Window**

- 3 consecutive runs per build, 2026-12-02, 13:13:47–13:16:02 UTC.
- Median reported; every run's `fetchTime` and LCP listed below.
- Two builds measured: before and after enabling gzip in `web/nginx.conf`.

## Numbers

| Build | LCP per run (ms) | **Median LCP** | Perf score | A11y score |
|---|---|---|---|---|
| bundle served uncompressed | 2702 / 2706 / 2706 | **2706 ms (2.71 s)** | 0.96 | 1.00 |
| bundle gzipped (shipped) | 1804 / 1806 / 1807 | **1806 ms (1.81 s)** | 1.00 | 1.00 |

Run timestamps (UTC) and supporting vitals:

| # | fetchTime | LCP (ms) | FCP (ms) | CLS | TBT (ms) |
|---|---|---|---|---|---|
| 1 | 13:13:47.929 | 2702 | 752 | 0 | 0 |
| 2 | 13:14:32.893 | 2706 | 754 | 0 | 0 |
| 3 | 13:14:42.899 | 2706 | 754 | 0 | 0 |
| 4 | 13:15:42.510 | 1804 | 752 | 0 | 0 |
| 5 | 13:15:52.501 | 1806 | 754 | 0 | 0 |
| 6 | 13:16:02.514 | 1807 | 755 | 0 | 0 |

Shipped median LCP **1806 ms** is inside the "good" band (≤ 2500 ms) for
the lab profile used. CLS 0 and TBT 0 in every run.

## What the measurement changed

The first three runs exposed a real defect in the web serving config: the
JS bundle was transferred **uncompressed** — Lighthouse `transferSize`
271,550 B (response body 271,294 B; `transferSize` includes headers).
Enabling nginx `gzip` for text assets cut the transfer to 99,357 B by the
same Lighthouse measure (99,033 B body by `curl`) and the median LCP from
2706 ms to 1806 ms (**−900 ms, −33%**); the performance score went
0.96 → 1.00. This is a measured before/after on the same profile and
window, not an estimate. The fix is four lines in `web/nginx.conf`.
Both transfer figures are reported so the Lighthouse and `curl` numbers
reconcile (ship code-review observation).

## Known limitation — ship review W3 (accepted, not re-measured)

The ship web-performance reviewer re-ran the shipped build with the same
tool and profile and observed **two modes**: LCP 752 ms (13:40:05 UTC) and
1806 / 1804 ms (13:44:19, 13:44:29 UTC). In the low mode the two bootstrap
reads finish before the first paint, so observed FCP = observed LCP =
235 ms. The two modes differ by 1054 ms — more than the recorded gzip
delta (900 ms).

The before/after blocks above were run **sequentially, not interleaved**.
The recorded delta therefore cannot be fully separated from that mode
switch. This is a real limitation of the measurement protocol, recorded
here instead of hidden.

Disposition (user decision 2026-12-02, D036): the interleaved
re-measurement was **not performed**. The numbers above stand as
recorded, with this limitation stated. The transfer reduction itself is
independently verified: 271,294 B uncompressed body vs 99,357 B transfer,
`Content-Encoding: gzip` on the shipped config.

What we would ship next: interleaved A/B runs (gzip on/off from the same
image, alternating), more runs per mode, and a report of both modes rather
than a single median. Also noted by the reviewer (not scored): hashed
assets carry no `Cache-Control`, so a repeat visit re-downloads ~98 KiB;
immutable caching for hashed assets is a follow-up, not part of this record.

## Accessibility audit (same tool)

Lighthouse's accessibility category runs **axe-core**. Score **1.00** in
all six runs, **zero failing audits** — no critical violations.

Keyboard-only path verified in a real browser (Tab / Enter / ArrowDown,
no mouse): focus lands on the first offer after start, on **Confirm
cancellation** after a successful accept, and on the final cancellation
message after confirm; a failed accept lands on its retry control. One
always-mounted `role="status"` (`aria-live="polite"`) region announces each
step; errors render in `role="alert"`. Offer selection is a native radio
group in a labeled `fieldset`, so arrow-key navigation comes from the
platform. Text colors are checked against white for WCAG AA contrast —
computed ratios: body text 17.40:1, muted status text 7.00:1, error text
9.28:1, button text on its surface 15.96:1, border 4.54:1
(`web/src/index.css` records them).

## Cache policy (D039) — verified headers

Before: no `Cache-Control` on the document or the assets (browser heuristic
caching). After, `curl -sI` against the rebuilt web image:

| Path | Cache-Control |
|---|---|
| `/`, `/index.html`, SPA fallback (`/some/route`) | `no-cache` |
| `/assets/index-<hash>.js` | `public, max-age=31536000, immutable` |
| `/dev-token.json` | `no-store` (unchanged) |

gzip is unchanged (`Content-Encoding: gzip` on the asset). The policy is
pinned by E2E assertions on the real response headers.

Why: Vite content-hashes the assets, so a new build cannot reuse an old
URL — immutable caching is safe and makes repeat visits fetch zero asset
bytes. The document must revalidate, otherwise a cached `index.html`
references hashes a redeploy removed (404 on load). This is a policy
verified by headers, not a new LCP measurement; the W3 limitation above
still stands.

## Reproduce

```bash
docker compose up --build -d
# CHROME_PATH must point at a Chrome/Chromium binary on the host.
CHROME_PATH=<chrome-binary> npx -y lighthouse@13.6.0 http://127.0.0.1:8081/ \
  --only-categories=performance,accessibility \
  --output=json --output-path=lighthouse.json --quiet \
  --chrome-flags="--headless=new --no-first-run --user-data-dir=<tmp-profile>"
```

Read `audits["largest-contentful-paint"].numericValue` (milliseconds) and
`categories.accessibility.score`. Run it three times and take the median.
Raw JSON reports are not committed: they embed host-specific paths.

## Limits — what we would ship next

- **Lab-only.** One device profile, simulated throttling, loopback server,
  no field variance. Production would collect RUM (`web-vitals`) and watch
  CrUX; INP in particular cannot be honestly measured in this lab pass.
- The dev-token bootstrap (D028) adds a serial round trip
  (`/dev-token.json` → subscription read) before content renders. A real
  session plus a preload or server-rendered summary would remove it.
- Compression is gzip at the nginx default level; Brotli or a higher
  `gzip_comp_level` would shave the bundle further (not measured here).
- The bundle is a single chunk (React + XState). Route-level splitting is
  not earned at this size; revisit if the app grows.
