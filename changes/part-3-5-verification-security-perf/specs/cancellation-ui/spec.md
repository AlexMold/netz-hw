# Delta — cancellation-ui (ADDED: static asset cache policy)

Runtime change in this change set: the web server's cache headers. The
existing cancellation-ui requirements (machine-driven flow, optimistic
accept, accessibility, measured Core Web Vital) are unchanged.

## ADDED Requirements

### Requirement: static asset cache policy
The web server SHALL send an explicit `Cache-Control` policy: Vite
content-hashed assets under `/assets/` SHALL be cacheable for one year and
marked `immutable`; the HTML document SHALL be `no-cache` so a redeploy is
picked up without a stale document referencing removed hashes; the
dev-only token bootstrap SHALL stay `no-store`. The policy SHALL be pinned
by an end-to-end assertion on the real response headers.

#### Scenario: hashed asset is immutable
- **WHEN** the browser requests a built asset under `/assets/`
- **THEN** the response carries `Cache-Control: public, max-age=31536000, immutable`

#### Scenario: HTML revalidates
- **WHEN** the browser requests the page document (including the SPA fallback route)
- **THEN** the response carries `Cache-Control: no-cache`, so the document is revalidated before reuse

#### Scenario: dev token is never cached
- **WHEN** the browser requests `/dev-token.json`
- **THEN** the response still carries `Cache-Control: no-store`

#### Scenario: policy pinned by a test
- **WHEN** the E2E suite runs against the compose stack
- **THEN** an assertion on the observed response headers fails if the asset or document policy regresses
