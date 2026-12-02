reviewed: 317e944..0ad4e5c | reviewedBy: web-performance-auditor | decisionLog: D014, D022, D026, D028, D029, D030, D031, D032, D033 | window: 2026-12-02 13:39-13:50 UTC | recheckCondition: diff changed / gates re-run / spec amended

# Ship review — web performance (part-2-cancellation-flow)

Scope: whole change, tasks 1-18. Route under test: `/` of the `web`
service (cancellation page, idle step).

## Checks

| # | Subject | Criterion | Requirement | State | Verdict |
|---|---|---|---|---|---|
| W1 | applicability | the change adds `web/` (Vite + React SPA) and a new route | required | evaluated | PASS |
| W2 | measurand | LCP named for route `/`, LCP element identified, CLS and TBT recorded; INP declared not measurable in lab | required | evaluated | PASS |
| W3 | number = indication | tool/profile/window present; delta against baseline taken with the same tool at the same point; shipped config matches the record | required | evaluated | DEGRADE |
| W4 | critical path | one JS chunk (99,357 B transfer) and one CSS file; no fonts, images or third-party origins; no lazy-load requirement in the delta spec | required | evaluated | PASS |
| W5 | forced reflow | no layout-read API in `web/src/` or `src/domain/` | optional | evaluated | PASS |
| W6 | a11y regressions | axe-core via Lighthouse 1.00 and zero failing audits in 3 runs; contrast values recomputed; radios labelled, `role="status"` mounted once, focus targets present | required | evaluated | PASS |

Aggregate: **DEGRADE**.

## Findings

### W3 evaluated — DEGRADE

The record reports one LCP median. It does not report the run-to-run modes
of the shipped build.

The same build and the same command gave LCP 752, 1806 and 1804 ms in
three consecutive runs at 13:40:05, 13:44:19 and 13:44:29 UTC. The record
gives 1806 ms.

The two modes differ by 1054 ms. The recorded gzip delta is 900 ms. One
build alone spans the recorded delta.

Cause of the low mode: the two bootstrap reads finish before the first
paint. The first paint is then the LCP paint. The trace shows observed
FCP = observed LCP = 235 ms and a last request end at 70 ms.

The "before" block and the "after" block are sequential, not interleaved.
The recorded delta therefore cannot be separated from this mode switch.

Reproduce: `npx -y lighthouse@13.6.0 http://127.0.0.1:8081/` with the
profile that `docs/cwv-measurement.md` records.

Report both modes, and repeat the before/after with interleaved runs.

What the check did confirm. The shipped `web/nginx.conf` serves the bundle
with `Content-Encoding: gzip`. The transfer size of the JS asset is 99,357 B
and matches the record exactly. The uncompressed body is 271,294 B. The
recorded profile reproduces: 412 x 823 CSS px, DPR 1.75, RTT 150 ms,
1638.4 kbps, CPU 4x, Lighthouse 13.6.0, HeadlessChrome 158. The LCP element
is `div#root > main > section > p` in every run.

## Evidence (own runs, shipped build)

| Run | fetchTime (UTC) | FCP (ms) | LCP (ms) | Perf | A11y |
|---|---|---|---|---|---|
| 1 | 13:40:05 | 752 | 752 | 1.00 | 1.00 |
| 2 | 13:44:19 | 754 | 1806 | 1.00 | 1.00 |
| 3 | 13:44:29 | 753 | 1804 | 1.00 | 1.00 |

Contrast ratios recomputed from `web/src/index.css`: body 17.40:1, muted
7.00:1, danger 9.28:1, button text 15.96:1, border 4.54:1, disabled text
6.42:1, focus outline 6.67:1.

## Notes, not scored

- Responses for hashed assets in `nginx.conf` carry no `Cache-Control`
  (Lighthouse `cache-insight` 0.5, estimated 98 KiB on a repeat visit).
- `unused-javascript` 0.5 estimates 52 KiB. The single-chunk decision is
  recorded in `docs/cwv-measurement.md`; no action requested.
- The working tree was not clean during this review. A concurrent pass
  modified `src/app.ts`, `src/services/cancellation.ts` and
  `tests/cancellation-service.test.ts`. These files are not part of the web
  route under test. The measured assets come from the built `web` image of
  the reviewed state.

## Recommended next pass

Re-run W3 after the measurement protocol is amended, and review the cache
header gap in the same pass.