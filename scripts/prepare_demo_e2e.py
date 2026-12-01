"""Generate synthetic TLS and an ignored env file for the public-demo E2E overlay.

The certificate covers demo.automiq.test (Caddy) and auth.automiq.test (fake OIDC). It is
short-lived and self-signed; nothing here is valid outside the local E2E profile.
"""

import base64
import secrets
from datetime import UTC, datetime, timedelta
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

HOSTS = ("demo.automiq.test", "auth.automiq.test")


def write_tls(target: Path) -> None:
    target.mkdir(parents=True, exist_ok=True)
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "automiq-demo-e2e")])
    now = datetime.now(UTC)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=2))
        .add_extension(
            x509.SubjectAlternativeName([x509.DNSName(host) for host in HOSTS]), critical=False
        )
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .sign(key, hashes.SHA256())
    )
    (target / "site.crt").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    key_path = target / "site.key"
    key_path.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    key_path.chmod(0o600)


def write_env(env_path: Path) -> None:
    # Keep an existing file so the persisted E2E database stays readable across runs.
    if env_path.exists():
        return
    db_password = secrets.token_hex(24)
    values = {
        "APP_ENV": "demo",
        "AUTOMIQ_DOMAIN": "demo.automiq.test",
        "CADDY_TLS": "/certs/site.crt /certs/site.key",
        "WEB_ORIGIN": "https://demo.automiq.test",
        "API_PUBLIC_URL": "https://demo.automiq.test",
        "API_INTERNAL_URL": "http://api:8000",
        "POSTGRES_USER": "automiq",
        "POSTGRES_PASSWORD": db_password,
        "POSTGRES_DB": "automiq",
        "DATABASE_URL": f"postgresql+asyncpg://automiq:{db_password}@postgres:5432/automiq",
        "REDIS_URL": "redis://redis:6379/0",
        "TEMPORAL_ADDRESS": "temporal:7233",
        "TEMPORAL_NAMESPACE": "default",
        "TEMPORAL_TASK_QUEUE": "automiq-bootstrap",
        "SESSION_SECRET": secrets.token_hex(32),
        "ENCRYPTION_KEY_REF": "demo-e2e",
        "INTEGRATION_ENCRYPTION_KEY": base64.b64encode(secrets.token_bytes(32)).decode(),
        "METRICS_TOKEN": secrets.token_hex(24),
        "OIDC_ISSUER": "https://auth.automiq.test:9443",
        "OIDC_CLIENT_ID": "automiq-demo-e2e",
        "OIDC_CLIENT_SECRET": secrets.token_hex(24),
        "INTEGRATION_PROVIDER_MODE": "fake",
        "LLM_PROVIDER_MODE": "fake",
        "HTTP_CONNECTOR_ENABLED": "false",
        "RUN_DETAIL_RETENTION_DAYS": "7",
        "RUN_SUMMARY_RETENTION_DAYS": "14",
    }
    env_path.write_text("".join(f"{k}={v}\n" for k, v in values.items()), encoding="utf-8")
    env_path.chmod(0o600)


def main() -> None:
    write_tls(Path("artifacts/e2e/demo/tls"))
    write_env(Path(".env.demo-e2e.local"))
    print("Synthetic demo TLS and ignored E2E environment file are ready")


if __name__ == "__main__":
    main()
