# Automiq

> **Live demo: [automiq.duckdns.org](https://automiq.duckdns.org)**: sign in with Google, then publish and run the one-click *Incident triage* starter in about a minute. GitHub, Slack, and the AI model are simulated, so nothing you do reaches a real service. [How it works](https://automiq.duckdns.org/how-it-works) covers the architecture and the life of a run. The demo runs on one small VM, and its data may be reset.

Automiq is a versioned workflow automation engine. A signed-in user can create a workspace, draw and publish a workflow, run it through Temporal, and inspect its progress. PostgreSQL holds workspace and run state; Redis and Temporal are local Compose services. Phase 4 adds signed GitHub issue triggers, schedules, and GitHub/Slack integrations. Phase 5 adds bounded agent classification and durable human approvals. Phase 6 adds local operations checks, limits, retention, and measured synthetic performance; all three fake-provider phase gates passed locally. HTTP actions use a deterministic mock by default; an operator can opt in to one restricted HTTPS GET destination.

## Requirements

- Docker Desktop with Compose
- Node.js 22+ and npm 11+
- Python 3.12 and [uv](https://docs.astral.sh/uv/)
- Playwright Chromium for browser checks

## Start locally

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
docker compose --env-file .env -f infra/compose.yaml up -d --build
docker compose --env-file .env -f infra/compose.yaml exec -T api uv run --frozen --no-dev alembic -c alembic.ini upgrade head
docker compose --env-file .env -f infra/compose.yaml exec -T worker uv run --frozen --no-dev python /app/scripts/smoke.py
```

The supplied `.env.example` contains local placeholders only. Keep `.env` local and replace those placeholders before exposing services. Open [the studio](http://localhost:3000/studio), choose a synthetic local identity, then create a workspace. The synthetic identities exist only while `APP_ENV` is `development` or `test`. For external sign-in, configure `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `API_PUBLIC_URL`, and a unique `SESSION_SECRET` for your HTTPS provider. A live provider exchange has not been verified in this local E2E suite.

## Verify the local slice

Install local dependencies once with `uv sync --frozen`, `npm.cmd --prefix apps/web ci`, and `npm.cmd --prefix apps/web exec playwright install chromium`. With Compose running and migrations applied:

```powershell
$env:UV_CACHE_DIR=(Join-Path (Get-Location) '.uv-cache')
$env:PYTHONPATH='apps/api;services/orchestrator'
uv run --frozen python scripts/check_phase1_workflows.py
uv run --frozen python scripts/check_phase2_runs.py
uv run --frozen python scripts/check_phase2_faults.py
npm.cmd --prefix apps/web run test:e2e
uv run --frozen ruff check .
uv run --frozen mypy
npm.cmd --prefix apps/web run lint
npm.cmd --prefix apps/web run typecheck
npm.cmd --prefix apps/web run build
docker compose --env-file .env -f infra/compose.yaml exec -T api uv run --frozen --no-dev alembic -c alembic.ini check
```

Set `UV_CACHE_DIR` to any writable local directory if the default cache is inaccessible. The Phase 2 fault script intentionally stops and starts the local API and worker; do not run it against a shared environment. Reports and theme/viewport screenshots are saved under the Git-ignored `artifacts/e2e/`. See [the runbook](docs/runbook.md) for recovery and evidence details.

### Restricted HTTPS GET

Set `HTTP_CONNECTOR_ENABLED=true` and `HTTP_CONNECTOR_ORIGIN=https://api.example.com` in the local, ignored `.env` only when you intend to allow requests to that named HTTPS host. Restart both API and worker. Workflow authors provide only a simple relative path and up to ten named boolean, numeric, or null response fields. The worker rejects unsafe DNS answers, verifies TLS for the configured hostname, refuses redirects, and caps response size and time. No credentials or arbitrary URLs belong in the graph. GET requests may be repeated by Temporal after a transient failure; providers should treat them as read-only. A production deployment also needs network-level egress controls.

The repeatable fake-provider security E2E, its setup and teardown commands, and ignored evidence paths are in the [runbook](docs/runbook.md). Normal Compose startup leaves this connector disabled.

### Phase 4 integrations

The [Phase 4 guide](docs/phase4.md) covers credential setup, webhook binding, Temporal schedules, provider retries, master-key rotation, and the reproducible fake-provider E2E commands. The integration key must be configured before creating integrations. No live GitHub or Slack calls are made by the fake-provider E2E profile.

### Phase 5 agents and approvals

The [Phase 5 guide](docs/phase5.md) covers the bounded LangGraph agent, encrypted issue input, approval inbox and signals, model configuration, and reproducible fake-provider E2E commands. The local gate used no paid LLM or live external provider calls.

### Phase 6 operations

The [Phase 6 guide](docs/phase6.md) covers metrics and traces, run admission limits, retention dry runs, and the synthetic full-stack operations check. The [deployment guide](docs/deployment.md) records setup decisions and API examples. `/internal/metrics` requires a configured scrape token; run detail and summary cleanup requires an explicit `--apply`.

### Custom app connections

Workspace owners can register custom apps with signed CloudEvents 1.0 event types and an optional HTTPS callback endpoint. Published workflows use a custom app event trigger and a signed callback action. Adding a standards-compliant app uses connection and workflow configuration; it does not require an app-specific Automiq connector. Start with the [custom app connection guide](docs/connect-custom-app.md) for setup and sample signing code. The [Phase 7 notes](docs/phase7.md) cover the local E2E setup and verification. Wait nodes can also pause a run until a correlated app event arrives or a GitHub pull request is merged.

### Zoho Projects

Workspace owners can add a Zoho Projects integration and use a workflow action to update a task status in one configured project. The connector supports US, EU, and India data centers and refreshes OAuth access tokens in the worker. Zoho task webhooks can enter through an app-side bridge and the standard signed custom-app connection. See the [Zoho Projects setup and E2E guide](docs/zoho-projects.md). A PR-merge wait node can close the task after a later merge.

### Public portfolio demo

`APP_ENV=demo` runs a public demo behind Caddy HTTPS with Google sign-in. Production security settings stay on, while GitHub, Slack, and the AI model are always simulated and outbound callbacks are refused. The [live demo](https://automiq.duckdns.org) runs this profile on a single AWS EC2 t4g.small (ARM) instance. Follow the [demo deployment guide](docs/deploy-demo.md) to deploy it on AWS EC2 or Oracle Cloud Always Free, with configuration checks, backups, operations, and the local E2E profile.

## Current boundaries

- The [API](apps/api/app/main.py) handles identity, workspace authorization, workflow definitions, and read APIs. Browser mutations use a signed session and CSRF token.
- The [worker](services/orchestrator/orchestrator/worker.py) starts queued runs from a database outbox. Temporal workflow code is deterministic; database writes, mock actions, and restricted HTTPS requests execute in activities.
- The [studio](apps/web/src/app/studio/page.tsx) supports light and dark themes, keyboard-accessible forms, and mobile layouts. The server remains the authority for graph validation and workspace permissions.
- Runs pin an immutable published version. Mock action effects use a stable key so retries can be reconciled. External exactly-once effects are not claimed.

See [architecture.md](architecture.md) and [migration notes](infra/migrations/README.md). `phase-planning.md` is a local ignored planning file. No commit or push is performed by the engineering agent.
