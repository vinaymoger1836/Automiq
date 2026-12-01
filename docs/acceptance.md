# Final demo acceptance

This maps each item in the [final acceptance checklist](../phase-planning.md#demo-scenario--final-acceptance-checklist) to repeatable evidence. Every run used local synthetic identities, the deterministic fake model, and fake GitHub/Slack adapters. No real provider was called and no production readiness claim is made.

## Checklist evidence

| # | Item | Evidence | Status |
|---|---|---|---|
| 1 | Sign in, workspace, GitHub integration, Slack destination | `acceptance.spec.ts` (UI), `phase4-integrations/report.json` (42 API checks) | Verified 2026-12-01 |
| 2 | Draw GitHub issue trigger → AI classification → severity condition → approval → notification | `acceptance.spec.ts` draws all nodes and branches in the studio, publishes, and runs both branches | Verified 2026-12-01 |
| 3 | Publish v1, edit, publish v2; v1 run stays pinned | `acceptance.spec.ts` publishes v2 after the run and confirms the run still shows Version 1 | Verified 2026-12-01 |
| 4 | Signed webhook repeated with the same delivery ID creates exactly one run | `acceptance.spec.ts` checks `duplicate: true`, the same run ID, and exactly one run in the studio list | Verified 2026-12-01 |
| 5 | Inspect attempts, state, redacted output, timeline, model/tool metrics in the UI | `acceptance.spec.ts` checks per-node attempts (including the fake Slack 429 retry), agent output with numeric token/cost/tool counts, absence of issue text and credentials, and the event timeline | Verified 2026-12-01 after the redaction fix below |
| 6 | Kill worker mid-run, restart, recover | `phase2-faults/report.json` (abrupt worker stop), `phase6-failures/report.json` (19 scenarios); side-effect semantics in [phase4.md](phase4.md) and [phase6.md](phase6.md) | Verified 2026-10-08 and 2026-10-10; not re-run on 2026-12-01 |
| 7 | Hold approval, restart worker, resume by authorized user, audit | `phase5-agent-approvals/report.json` (47 scenarios with `PHASE5_RESTART_WORKER=1`) | Re-run and passed 2026-12-01 |
| 8 | Invalid agent tool call fails closed | Same Phase 5 report: `unknown_tool`, `over_quota`, and malformed output fail closed | Re-run and passed 2026-12-01 |
| 9 | Reproducible benchmarks | `phase6-load/report.json`; numbers and settings in [measured-highlights.md](measured-highlights.md) | Measured 2026-10-10 |
| 10 | README, diagrams, demo video/screenshots, resume bullets | README, [architecture.md](../architecture.md) diagram, ADRs, screenshots under `artifacts/e2e/`, [measured-highlights.md](measured-highlights.md) | **Open: no demo video recorded**; [demo.md](demo.md) has an outline only |

## Fix found during acceptance

The run inspection API redacted every key containing `token`, so the agent's `input_tokens` and `output_tokens` counts appeared as `[redacted]` to owners. `apps/api/app/runs.py` now exempts only integer values under `input_tokens`, `output_tokens`, and `total_tokens`. Strings, booleans, and every other secret-like key are still redacted. The acceptance spec asserts numeric counts, no `[redacted]` marker in agent output, and no synthetic credential text anywhere on the page. The Phase 5 security regression (47 scenarios, including prompt-injection and credential-exfiltration cases) passed after the change.

The Phase 4 browser spec had stopped working after the custom-app panel (P7-04) added a second `Name` field and reused the `.integration-section` class. Its locators now use the integration form ID and the integrations section's heading reference. It passed again on 2026-12-01.

## Reproduce

From the repository root on Windows PowerShell with Docker Desktop running. Create `.env` from `.env.example` and the ignored `.env.phase4.local` synthetic encryption key as described in [phase5.md](phase5.md). Never use a live provider key in this profile.

```powershell
$f = @('--env-file','.env','--env-file','.env.phase4.local','-f','infra/compose.yaml','-f','infra/compose.phase4-e2e.yaml')
docker compose @f up -d --build
docker compose @f exec -T api uv run --frozen --no-dev alembic upgrade head
docker compose @f exec -T api uv run --frozen --no-dev alembic check
Push-Location apps/web
node_modules\.bin\playwright.cmd test --config=playwright.acceptance.config.ts
node_modules\.bin\playwright.cmd test --config=playwright.phase4.config.ts
Pop-Location
$env:PHASE5_RESTART_WORKER = '1'
uv run --frozen python scripts/check_phase5_agent_approvals.py
```

## Observed result (2026-12-01)

- Acceptance spec: 1 Chromium scenario passed in two consecutive runs with the final assertions, about 23 seconds each. Two earlier passing runs used weaker metric assertions that missed the redaction bug. It covers 10 steps: sign-in, integrations, drawing, webhook binding, deduplication, approval, inspection, the false branch, v2 pinning, and theme/viewport evidence.
- No horizontal overflow at 375, 768, 1280, and 1440 px in light and dark themes. Screenshots at 375 and 1280 px in both themes were reviewed.
- Phase 4 browser spec: 1 passed. Phase 5 full-stack script: 47 passed.
- Ruff, mypy, ESLint, and TypeScript passed. Alembic reported no new operations.

Evidence (Git-ignored): `artifacts/e2e/acceptance/` (`report.json`, `playwright.xml`, four screenshots, traces kept on failure), `artifacts/e2e/phase4-browser/`, and `artifacts/e2e/phase5-agent-approvals/report.json`.

Environment: Windows 11, Python 3.12.10, uv 0.12.23, Node.js 24.15.0, Playwright 1.64.0 (Chromium), Docker Engine 29.6.2, Compose 5.3.1, PostgreSQL 16.6, Redis 7.4.2, Temporal 1.27.2, `INTEGRATION_PROVIDER_MODE=fake`, and the fake model profile.
