"""Synthetic OpenID Connect provider for the public-demo E2E overlay only.

It implements the authorization-code flow that the API's OIDC client uses: discovery,
authorize, token (client_secret_basic or client_secret_post), and JWKS. Every login
returns one fixed synthetic visitor with a verified email. Never expose it publicly.
"""

import base64
import hmac
import json
import os
import secrets
import ssl
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from typing import Any
from urllib.parse import parse_qs, urlencode, urlsplit

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

ISSUER = os.environ["FAKE_OIDC_ISSUER"].rstrip("/")
CLIENT_ID = os.environ["FAKE_OIDC_CLIENT_ID"]
CLIENT_SECRET = os.environ["FAKE_OIDC_CLIENT_SECRET"]
REDIRECT_URI = os.environ["FAKE_OIDC_REDIRECT_URI"]
CERT_FILE = os.environ.get("FAKE_OIDC_CERT", "/certs/site.crt")
KEY_FILE = os.environ.get("FAKE_OIDC_KEY", "/certs/site.key")
KEY_ID = "fake-oidc-1"
SIGNING_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
VISITOR = {
    "sub": "demo-visitor-1",
    "email": "visitor@example.test",
    "email_verified": True,
    "name": "Demo Visitor",
}
CODES: dict[str, dict[str, Any]] = {}
LOCK = Lock()


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def b64_int(value: int) -> str:
    return b64(value.to_bytes((value.bit_length() + 7) // 8, "big"))


def sign(claims: dict[str, Any]) -> str:
    header = {"alg": "RS256", "typ": "JWT", "kid": KEY_ID}
    signing_input = f"{b64(json.dumps(header).encode())}.{b64(json.dumps(claims).encode())}"
    signature = SIGNING_KEY.sign(signing_input.encode(), padding.PKCS1v15(), hashes.SHA256())
    return f"{signing_input}.{b64(signature)}"


def jwks() -> dict[str, Any]:
    numbers = SIGNING_KEY.public_key().public_numbers()
    key = {
        "kty": "RSA",
        "use": "sig",
        "alg": "RS256",
        "kid": KEY_ID,
        "n": b64_int(numbers.n),
        "e": b64_int(numbers.e),
    }
    return {"keys": [key]}


def discovery() -> dict[str, Any]:
    return {
        "issuer": ISSUER,
        "authorization_endpoint": f"{ISSUER}/authorize",
        "token_endpoint": f"{ISSUER}/token",
        "jwks_uri": f"{ISSUER}/jwks",
        "response_types_supported": ["code"],
        "subject_types_supported": ["public"],
        "id_token_signing_alg_values_supported": ["RS256"],
        "scopes_supported": ["openid", "email", "profile"],
        "token_endpoint_auth_methods_supported": ["client_secret_basic", "client_secret_post"],
    }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        # Do not log codes, nonces, or client credentials.
        return

    def send_json(self, status: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        url = urlsplit(self.path)
        query = {key: values[0] for key, values in parse_qs(url.query).items()}
        if url.path == "/.well-known/openid-configuration":
            self.send_json(200, discovery())
        elif url.path == "/jwks":
            self.send_json(200, jwks())
        elif url.path == "/authorize":
            if (
                query.get("client_id") != CLIENT_ID
                or query.get("redirect_uri") != REDIRECT_URI
                or query.get("response_type") != "code"
                or "openid" not in query.get("scope", "").split()
            ):
                self.send_json(400, {"error": "invalid_request"})
                return
            code = secrets.token_urlsafe(24)
            with LOCK:
                CODES[code] = {"nonce": query.get("nonce"), "expires": time.time() + 60}
            location = (
                f"{REDIRECT_URI}?{urlencode({'code': code, 'state': query.get('state', '')})}"
            )
            self.send_response(302)
            self.send_header("Location", location)
            self.send_header("Content-Length", "0")
            self.end_headers()
        else:
            self.send_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        if urlsplit(self.path).path != "/token":
            self.send_json(404, {"error": "not_found"})
            return
        length = int(self.headers.get("Content-Length") or "0")
        if length > 4096:
            self.send_json(413, {"error": "invalid_request"})
            return
        form = {
            key: values[0] for key, values in parse_qs(self.rfile.read(length).decode()).items()
        }
        client_id, client_secret = form.get("client_id", ""), form.get("client_secret", "")
        authorization = self.headers.get("Authorization", "")
        if authorization.startswith("Basic "):
            decoded = base64.b64decode(authorization[6:]).decode()
            client_id, _, client_secret = decoded.partition(":")
        if not (
            hmac.compare_digest(client_id, CLIENT_ID)
            and hmac.compare_digest(client_secret, CLIENT_SECRET)
        ):
            self.send_json(401, {"error": "invalid_client"})
            return
        with LOCK:
            grant = CODES.pop(form.get("code", ""), None)
        if (
            grant is None
            or grant["expires"] < time.time()
            or form.get("grant_type") != "authorization_code"
            or form.get("redirect_uri") != REDIRECT_URI
        ):
            self.send_json(400, {"error": "invalid_grant"})
            return
        now = int(time.time())
        claims: dict[str, Any] = {"iss": ISSUER, "aud": CLIENT_ID, "iat": now, "exp": now + 300}
        claims.update(VISITOR)
        if grant["nonce"]:
            claims["nonce"] = grant["nonce"]
        self.send_json(
            200,
            {
                "access_token": secrets.token_urlsafe(24),
                "token_type": "Bearer",
                "expires_in": 300,
                "scope": "openid email profile",
                "id_token": sign(claims),
            },
        )


def main() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", 9443), Handler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(CERT_FILE, KEY_FILE)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
