# Changelog

## Unreleased

- Added a guided demo path: an *Incident triage* starter (AI agent → condition → approval → action) with a prefilled sample incident, a four-step guide on the home page, and a public `/how-it-works` page covering architecture, the run lifecycle, reliability, and security.
- Added a public `/privacy` notice, linked from the home page, for the Google sign-in consent screen.
- Added `APP_ENV=demo` for a public portfolio deployment: Caddy HTTPS, Google OIDC, private services, simulated providers only, refused outbound callbacks, and startup checks for unsafe configuration. OIDC sign-in now returns to the studio.
- Security: upgraded Next.js to 16.4.6 and authlib to 1.9.10 (plus certifi, joserfc, OpenTelemetry, and dev tooling) to clear published advisories; removed the unused `zod` dependency.
- Added a browser acceptance flow for the final demo checklist. Run inspection now shows agent token counts instead of redacting them as credentials.
- Added bounded app-event and GitHub PR merge wait nodes with editor controls and a verified synthetic task auto-close flow.
- Added local workspace sign-in, role-aware workflow management, graph validation, immutable publishing, and audit records.
- Added durable manual runs through a PostgreSQL outbox and Temporal worker, with retry, deadline, event history, and viewer-redacted inspection.
- Added the responsive visual studio with light and dark themes, browser-based authoring, run progress, and an editor/viewer E2E flow.
- Added an opt-in, single-origin HTTPS GET action with DNS/IP checks, pinned-address TLS, redirect refusal, bounded responses, and local fake-provider E2E evidence. Default local startup still disables real egress.
