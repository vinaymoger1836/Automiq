"""Verify that the API refuses unsafe public-demo configurations at startup.

Runs the real API image through Docker Compose with one unsafe override per case and
expects a non-zero exit with the matching validation message. Then confirms the
unmodified demo configuration loads. Writes a sanitized report; secret values are never
printed because only the expected message substring is matched.
"""

import json
import subprocess
import sys
from pathlib import Path

COMPOSE = [
    "docker",
    "compose",
    "-p",
    "automiq-demo",
    "--env-file",
    ".env.demo-e2e.local",
    "-f",
    "infra/compose.yaml",
    "-f",
    "infra/compose.demo.yaml",
    "-f",
    "infra/compose.demo-e2e.yaml",
]
LOAD = [
    "uv",
    "run",
    "--frozen",
    "--no-dev",
    "python",
    "-c",
    "from app.config import get_settings; get_settings(); print('settings ok')",
]
CASES = [
    (
        "real integration providers refused",
        {"INTEGRATION_PROVIDER_MODE": "real"},
        "Demo mode requires fake",
    ),
    (
        "real HTTP connector refused",
        {"HTTP_CONNECTOR_ENABLED": "true", "HTTP_CONNECTOR_ORIGIN": "https://example.com"},
        "Demo mode requires fake",
    ),
    ("missing OIDC refused", {"OIDC_ISSUER": ""}, "HTTPS OIDC"),
    ("plain HTTP origin refused", {"WEB_ORIGIN": "http://demo.automiq.test"}, "HTTPS OIDC"),
    (
        "placeholder session secret refused",
        {"SESSION_SECRET": "local-only-replace-before-auth-xxxxxxxx"},
        "HTTPS OIDC",
    ),
    ("short session secret refused", {"SESSION_SECRET": "a" * 20}, "HTTPS OIDC"),
    ("missing metrics token refused", {"METRICS_TOKEN": ""}, "metrics scrape token"),
    (
        "default database password refused",
        {"DATABASE_URL": "postgresql+asyncpg://automiq:local-only-change-me@postgres:5432/automiq"},
        "unique database password",
    ),
    ("missing encryption key refused", {"INTEGRATION_ENCRYPTION_KEY": ""}, "encryption key"),
    ("unknown environment refused", {"APP_ENV": "staging"}, "APP_ENV must be"),
]


def run(overrides: dict[str, str]) -> subprocess.CompletedProcess[str]:
    flags = [part for key, value in overrides.items() for part in ("-e", f"{key}={value}")]
    return subprocess.run(
        [*COMPOSE, "run", "--rm", "--no-deps", *flags, "api", *LOAD],
        capture_output=True,
        text=True,
        timeout=180,
    )


def main() -> None:
    scenarios: list[dict[str, object]] = []
    baseline = run({})
    scenarios.append(
        {
            "name": "demo configuration loads",
            "passed": baseline.returncode == 0 and "settings ok" in baseline.stdout,
        }
    )
    for name, overrides, expected in CASES:
        result = run(overrides)
        scenarios.append(
            {
                "name": name,
                "passed": result.returncode != 0 and expected in result.stdout + result.stderr,
            }
        )
    passed = all(item["passed"] for item in scenarios)
    report = {
        "status": "passed" if passed else "failed",
        "count": len(scenarios),
        "scenarios": scenarios,
    }
    target = Path("artifacts/e2e/demo")
    target.mkdir(parents=True, exist_ok=True)
    (target / "config-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    for item in scenarios:
        print(("PASS " if item["passed"] else "FAIL ") + str(item["name"]))
    print(f"Demo config checks {report['status']}: {len(scenarios)} scenarios")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
