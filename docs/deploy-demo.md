# Deploy the public portfolio demo

This guide runs Automiq as a public demo on one free Oracle Cloud ARM VM. Caddy provides HTTPS and Google provides sign-in. Visitors sign in with a Google account and can build, publish, and run workflows. GitHub, Slack, and the AI model are always simulated, so visitors cannot cause real external effects or API costs.

`APP_ENV=demo` keeps the production protections. It requires HTTPS OIDC, HTTPS origins, a strong session secret, a metrics token, an encryption key, and a non-default database password. It disables local test identities and uses Secure, HttpOnly session cookies. It also refuses to start unless every provider is simulated and the real HTTP connector is off, and it rejects outbound custom-app callbacks. The API refuses unsafe configurations at startup.

This is a portfolio demo, not a verified production deployment. It runs on a single VM with no high availability, and backups are local unless you copy them elsewhere.

## Architecture

```text
Internet ──443/80──▶ Caddy ──▶ web (Next.js) ──/auth, /api/v1──▶ api (FastAPI)
                                                                  │
            private Compose network: postgres · redis · temporal · worker
```

Only Caddy publishes ports. The API, metrics endpoint, database, Redis, and Temporal are reachable only on the private Compose network. A one-shot `migrate` service applies Alembic migrations before the API starts. Files: [`infra/compose.demo.yaml`](../infra/compose.demo.yaml), [`infra/Caddyfile.demo`](../infra/Caddyfile.demo), [`.env.demo.example`](../.env.demo.example).

## 1. Create the VM

1. Create an [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/) account. Signup asks for a card for identity verification.
2. Create a compute instance using **Ubuntu 24.04 (aarch64)** and shape **VM.Standard.A1.Flex**. Check the current [Always Free limits](https://docs.oracle.com/iaas/Content/FreeTier/resourceref.htm): 2026 reports say the A1 allowance dropped from 4 OCPU / 24 GB to 2 OCPU / 12 GB. 2 OCPU / 12 GB is enough. Use a boot volume of at least 50 GB and add your SSH public key.
3. Optional: reserve the public IP so it survives instance recreation.
4. In the instance's VCN **security list**, add ingress rules from `0.0.0.0/0` for TCP 80 and TCP 443. UDP 443 is optional and enables HTTP/3.
5. Oracle's Ubuntu images also block ports in the OS firewall. SSH in and run:

   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

6. Install Docker Engine and the Compose plugin by following [Docker's Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/). Then run `sudo usermod -aG docker $USER` and log in again.

Oracle may reclaim Always Free instances that stay idle for long periods. Check Oracle's current idle-instance policy if the demo gets little traffic.

## 2. Choose a hostname

The simplest free option uses your VM's IP with dashes and `sslip.io`. For example, IP `203.0.113.10` becomes `203-0-113-10.sslip.io`, which resolves to that IP with no DNS setup.

Google must accept the redirect URI in step 3. If Google rejects the sslip.io hostname, use a domain you own or a free dynamic-DNS subdomain with an A record pointing to the VM. Caddy works with any of them.

## 3. Create the Google sign-in client

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. Open the OAuth consent screen (Google Auth Platform). Choose **External**, set the app name and support email, and keep only the `openid`, `email`, and `profile` scopes.
   Google will not publish the app until **Branding** also has:
   - an application home page: `https://<your-hostname>/`;
   - a privacy policy link: `https://<your-hostname>/privacy` (served by the web app);
   - `<your-hostname>` under **Authorized domains**.
3. Publish the app. While the status is **Testing**, only listed test users can sign in.
4. Under **Credentials**, create an **OAuth client ID** of type **Web application**. Add this authorized redirect URI:

   ```text
   https://<your-hostname>/auth/callback
   ```

5. Keep the client ID and secret for the server's `.env`. Never commit them or paste them into issues or chat.

Automiq accepts a Google identity only when Google reports the email as verified.

## 4. Configure the server

```bash
git clone <your-repository-url> automiq && cd automiq
cp .env.demo.example .env
chmod 600 .env
openssl rand -hex 32     # use separate values for POSTGRES_PASSWORD, SESSION_SECRET, METRICS_TOKEN
openssl rand -base64 32  # INTEGRATION_ENCRYPTION_KEY
nano .env
```

Replace every placeholder:
- Set `AUTOMIQ_DOMAIN` to your hostname, and set `WEB_ORIGIN` and `API_PUBLIC_URL` to `https://` followed by your hostname. They are the same URL, because the web app proxies `/auth` and `/api/v1`.
- Set `CADDY_TLS` to a real email address, which Let's Encrypt uses for certificate notices. Let's Encrypt rejects placeholder domains such as `example.com`, and Caddy then cannot obtain a certificate, so HTTPS fails at the TLS handshake.
- Put the same random password in `POSTGRES_PASSWORD` and inside `DATABASE_URL`.
- Fill in the Google client ID and secret.

Leave the provider settings as they are. Demo mode refuses to start if they are changed.

Check the configuration before starting. This command prints `settings ok` or the validation error without echoing secret values:

```bash
C="docker compose --env-file .env -f infra/compose.yaml -f infra/compose.demo.yaml"
$C build api
$C run --rm --no-deps api uv run --frozen --no-dev python -c "from app.config import get_settings; get_settings(); print('settings ok')"
```

## 5. Start and verify

```bash
$C up -d --build
$C ps
```

The first build takes several minutes on the ARM VM. Caddy obtains the certificate when the stack starts. Then check:

- `curl -sI https://<your-hostname> | grep -i strict-transport-security` shows HSTS.
- `curl -s -o /dev/null -w '%{http_code}\n' https://<your-hostname>/internal/metrics` prints `404`.
- Open `https://<your-hostname>/studio`. The **Public demo** banner appears and only **Continue with SSO** is offered.
- Sign in with Google, create a workspace and a workflow with the default **Incident triage** starting point. Publish it, start a run with the sample incident, and approve the request.

## 6. Operate

| Task | Command (from the repository directory) |
|---|---|
| Logs | `$C logs -f --tail=100 api worker caddy` |
| Update | `git pull && $C up -d --build` (migrations run automatically) |
| Back up PostgreSQL | `$C exec -T postgres pg_dump -U automiq -Fc automiq > ~/backups/automiq-$(date +%F).dump` |
| Retention dry run | `$C exec -T api uv run --frozen --no-dev python /app/scripts/cleanup_retention.py` |
| Apply retention | Same command with `--apply`; repeat until `details` is zero |
| Temporal UI (operator only) | `$C --profile ops up -d temporal-ui`, then `ssh -L 8080:localhost:8080 <vm>` and open `http://localhost:8080` |
| Reset all demo data | `$C down -v` (**deletes every volume, including the database**; back up first) |

For a long-running demo, schedule the backup and the retention `--apply` command with `cron`. Copy backups off the VM if you need to keep them. The `.env` file is the only secret store, so keep a private copy of it somewhere safe: losing `INTEGRATION_ENCRYPTION_KEY` makes stored integration credentials unreadable.

## Limits and known risks

- Anyone with a Google account can sign in and create workspaces. Per-workspace run caps and request rate limits apply. The defaults in `.env.demo.example` are tighter than local ones.
- Workflows can only reach simulated providers. Custom-app callback URLs are refused by both the API and the worker. Inbound signed app events still work.
- A single VM has no failover. Temporal and PostgreSQL share the VM's disk.
- Live Google sign-in has not been tested by the project's automated suite. E2E uses a synthetic OIDC provider (below), so verify sign-in manually after deployment.

## Local verification (E2E)

The demo profile can be exercised locally with the same Caddy configuration. Two synthetic pieces stand in for the real services:
- a short-lived self-signed certificate instead of Let's Encrypt;
- `scripts/fake_oidc_provider.py` instead of Google.

They run as a separate Compose project (`automiq-demo`), so the local development database is untouched. The browser maps `demo.automiq.test` and `auth.automiq.test` to loopback.

```powershell
uv run --frozen python scripts/prepare_demo_e2e.py   # synthetic TLS + ignored .env.demo-e2e.local
$f = @('-p','automiq-demo','--env-file','.env.demo-e2e.local','-f','infra/compose.yaml','-f','infra/compose.demo.yaml','-f','infra/compose.demo-e2e.yaml')
docker compose @f up -d --build --wait
uv run --frozen python scripts/check_demo_config.py
Push-Location apps/web
node_modules\.bin\playwright.cmd test --config=playwright.demo.config.ts
Pop-Location
docker compose @f down       # add -v to discard the E2E volumes
```

Host ports 80, 443, and 9443 must be free. The synthetic certificate is valid for two days. After that, OIDC sign-in in this profile fails closed: the API refuses the expired certificate. Re-run `prepare_demo_e2e.py`, then `docker compose @f restart caddy api fake-oidc`.

Measured memory on 2026-12-05, after one demo E2E run: about 770 MiB in total across postgres (192), temporal (182), worker (154), api (110), web (105), caddy (15), and redis (9). The test-only fake OIDC provider is excluded. Allow room for the operating system and image builds. A 2 GB VM needs swap, and a 6 GB or larger VM is comfortable.

Observed on 2026-12-01 (Windows 11, Docker Engine 29.6.2, Compose 5.3.1, Python 3.12.10, Node.js 24.15.0, Playwright 1.64.0 Chromium, Caddy 2.10.2):

- `check_demo_config.py`: 11 scenarios passed. The demo configuration loads. Startup is refused for each of these: real providers, the HTTP connector, missing OIDC, an HTTP origin, a placeholder or short session secret, a missing metrics token, the default database password, a missing encryption key, and an unknown `APP_ENV`.
- `playwright.demo.config.ts`: 1 scenario passed in two consecutive runs. It covers:
  - the HTTP→HTTPS redirect and security headers, with `Server` and `X-Powered-By` removed;
  - 404 for `/internal/metrics`, `/health/ready`, `/docs`, and `/openapi.json`;
  - no local identities (`/auth/dev` returns 404);
  - OIDC sign-in returning to `/studio` with a Secure, HttpOnly, SameSite=Lax session cookie;
  - a simulated AI-agent run with numeric token usage;
  - refusal of an outbound app callback.

  Light and dark themes showed no horizontal overflow at 375, 768, 1280, and 1440 px; the 375 and 1280 px screenshots were reviewed.
- Observed on 2026-12-21 after adding the guided demo path: `playwright.demo.config.ts` passed (1 scenario) and additionally covers:
  - the home page four-step guide and the public `/how-it-works` and `/privacy` pages, with no horizontal overflow in either theme at 375, 768, 1280, and 1440 px;
  - the *Incident triage* starter selected by default, creating 7 nodes and 6 connections;
  - a critical incident waiting for approval, then completing with the normal branch skipped;
  - a normal incident completing without approval.
- Dependency scans before deployment found critical Next.js advisories for versions 16.0.0–16.4.4. One of them covers self-hosted apps that forward fetched responses, which is the web proxy pattern used here. They also found eight `authlib` advisories affecting the OIDC client. The following changes fixed them:
  - Next.js upgraded to 16.4.6;
  - non-breaking `npm audit fix` updates applied;
  - the unused `zod` dependency removed;
  - `authlib` upgraded to 1.9.10, `certifi` to 2026.11.20, `joserfc` to 1.8.0, and OpenTelemetry to 1.45.2.

  Afterwards `npm audit` reported 0 vulnerabilities and `pip-audit` reported none across the locked Python packages.
- After those upgrades, all of these passed:
  - the demo config checks (11) and the demo spec (twice);
  - the acceptance spec and the Phase 4, Phase 5, and custom-app browser specs;
  - the Phase 4 integrations script (42), the Phase 5 script (47, with worker restart), and the Phase 7 custom-app E2E (39).
- The Phase 6 OpenTelemetry check was not re-run after the patch-level OpenTelemetry upgrade.

Evidence (Git-ignored): `artifacts/e2e/demo/` contains `config-report.json`, `report.json`, `playwright.xml`, eight screenshots, and `security/` (`npm-audit.json`, `pip-audit.json`), with traces kept on failure. The worker-side callback refusal is a second safeguard and is not reached in E2E, because the API refuses first.
