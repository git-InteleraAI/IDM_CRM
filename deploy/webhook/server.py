"""
Secure host-side deployment webhook handler for IntelEra DM Portal.

Security controls:
- POST /webhook/deploy only
- HMAC-SHA256 verification against raw request bytes using constant-time comparison
- Persistent SQLite replay protection on authenticated SHA-256 payload digests (with TTL cleanup)
- Strict repository, branch (refs/heads/main), and 40-char commit SHA validation
- Non-blocking lock preventing concurrent deployments
- Idempotent handling when requested commit SHA is already deployed
- Executes only the fixed deployment script (optionally via restricted sudo)
- Never logs secrets or accepts arbitrary shell commands/image names
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import sqlite3
import subprocess
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("idm-webhook")

COMMIT_SHA_RE = re.compile(r"^[0-9a-f]{40}$")
MAX_BODY_BYTES = 65_536
DEFAULT_REPLAY_TTL_SECONDS = 86_400  # 24 hours
_deploy_lock = threading.Lock()


class ReplayStore:
    """Durable SQLite store for processed authenticated webhook payload digests."""

    def __init__(
        self,
        db_path: str | Path,
        ttl_seconds: int = DEFAULT_REPLAY_TTL_SECONDS,
    ) -> None:
        self.db_path = Path(db_path)
        self.ttl_seconds = ttl_seconds
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=5.0, isolation_level=None)
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS processed_webhooks (
                    payload_digest TEXT PRIMARY KEY,
                    commit_sha TEXT NOT NULL,
                    processed_at REAL NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_processed_webhooks_at ON processed_webhooks (processed_at)"
            )

    def cleanup_expired(self, now: float | None = None) -> int:
        cutoff = (now if now is not None else time.time()) - self.ttl_seconds
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM processed_webhooks WHERE processed_at < ?",
                (cutoff,),
            )
            return cur.rowcount

    def check_and_record(
        self,
        payload_digest: str,
        commit_sha: str,
        now: float | None = None,
    ) -> bool:
        """
        Atomically purge expired entries and record payload_digest if unseen.
        Returns True if recorded (fresh request), False if already seen (replay).
        """
        ts = now if now is not None else time.time()
        cutoff = ts - self.ttl_seconds
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                conn.execute(
                    "DELETE FROM processed_webhooks WHERE processed_at < ?",
                    (cutoff,),
                )
                existing = conn.execute(
                    "SELECT 1 FROM processed_webhooks WHERE payload_digest = ?",
                    (payload_digest,),
                ).fetchone()
                if existing is not None:
                    conn.execute("ROLLBACK")
                    return False

                conn.execute(
                    "INSERT INTO processed_webhooks (payload_digest, commit_sha, processed_at) VALUES (?, ?, ?)",
                    (payload_digest, commit_sha, ts),
                )
                conn.execute("COMMIT")
                return True
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def remove(self, payload_digest: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "DELETE FROM processed_webhooks WHERE payload_digest = ?",
                (payload_digest,),
            )


def verify_hmac_signature(
    secret: str,
    body: bytes,
    signature_header: str | None,
) -> bool:
    """Verify GitHub-style sha256=<hex> HMAC signature in constant time."""
    if not secret or not signature_header:
        return False

    if not signature_header.startswith("sha256="):
        return False

    provided_hex = signature_header[len("sha256="):].strip().lower()
    expected_hex = hmac.new(
        secret.encode("utf-8"),
        body,
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(provided_hex, expected_hex)


def validate_deploy_payload(
    payload: Any,
    expected_repo: str,
    expected_ref: str = "refs/heads/main",
) -> tuple[bool, str]:
    """Validate repository, branch ref, and 40-char lowercase commit SHA."""
    if not isinstance(payload, dict):
        return False, "Payload must be a JSON object."

    repo = payload.get("repository")
    if not isinstance(repo, str) or repo.strip() != expected_repo:
        return False, "Unexpected repository."

    ref = payload.get("ref")
    if not isinstance(ref, str) or ref.strip() != expected_ref:
        return False, "Deployments are restricted to refs/heads/main."

    commit_sha = payload.get("commit_sha")
    if not isinstance(commit_sha, str) or not COMMIT_SHA_RE.fullmatch(commit_sha.strip()):
        return False, "Invalid commit_sha format (expected 40-char lowercase hex)."

    return True, commit_sha.strip()


def is_already_deployed(state_file: str | Path, commit_sha: str) -> bool:
    """Return True if .deploy_state shows commit_sha is already active and healthy."""
    path = Path(state_file)
    if not path.is_file():
        return False

    state: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            state[k.strip()] = v.strip()

    return (
        state.get("CURRENT_SHA") == commit_sha
        and state.get("LAST_STATUS") == "success"
    )


def build_deploy_command(
    script_path: str,
    commit_sha: str,
    use_sudo: bool = False,
) -> list[str]:
    if use_sudo:
        return ["sudo", "-n", script_path, commit_sha]
    return [script_path, commit_sha]


def run_deploy_script(
    script_path: str,
    commit_sha: str,
    use_sudo: bool = False,
) -> tuple[bool, str]:
    """Execute the fixed deployment script with validated commit SHA."""
    if not COMMIT_SHA_RE.fullmatch(commit_sha):
        return False, "Invalid commit SHA."

    cmd = build_deploy_command(script_path, commit_sha, use_sudo=use_sudo)
    logger.info("Starting deployment for commit %s", commit_sha)
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=300,
            check=False,
        )
        if proc.returncode != 0:
            logger.error(
                "Deployment failed for %s (exit=%s): %s",
                commit_sha,
                proc.returncode,
                proc.stderr.strip()[:500],
            )
            return False, f"Deployment script failed with exit code {proc.returncode}."

        logger.info("Deployment succeeded for commit %s", commit_sha)
        return True, "Deployment completed successfully."
    except subprocess.TimeoutExpired:
        logger.error("Deployment timed out for commit %s", commit_sha)
        return False, "Deployment script timed out."


def run_deployment_background(
    script_path: str,
    commit_sha: str,
    use_sudo: bool,
    payload_digest: str,
    store: ReplayStore,
) -> None:
    """Run deployment in the background and retain the lock until completion."""
    try:
        ok, message = run_deploy_script(
            script_path, commit_sha, use_sudo=use_sudo
        )
        if not ok:
            logger.error(
                "Background deployment failed for %s: %s",
                commit_sha, message,
            )
            store.remove(payload_digest)
    except Exception:
        logger.exception(
            "Unexpected background deployment error for %s", commit_sha
        )
        try:
            store.remove(payload_digest)
        except Exception:
            logger.exception(
                "Could not remove replay record for %s", commit_sha
            )
    finally:
        _deploy_lock.release()


class WebhookHandler(BaseHTTPRequestHandler):
    server_version = "IDMWebhook/2.0"

    def log_message(self, format: str, *args: Any) -> None:
        logger.info("%s - %s", self.address_string(), format % args)

    def _send_json(self, status: HTTPStatus, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status.value)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _get_replay_store(self) -> ReplayStore:
        store = getattr(self.server, "replay_store", None)
        if store is None:
            db_path = os.environ.get("REPLAY_DB_PATH", "/var/lib/idm-webhook/replay.db")
            ttl = int(os.environ.get("REPLAY_TTL_SECONDS", str(DEFAULT_REPLAY_TTL_SECONDS)))
            store = ReplayStore(db_path, ttl_seconds=ttl)
            self.server.replay_store = store  # type: ignore[attr-defined]
        return store

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(HTTPStatus.OK, {"status": "healthy"})
            return
        self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"detail": "Method not allowed."})

    def do_PUT(self) -> None:
        self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"detail": "Method not allowed."})

    def do_DELETE(self) -> None:
        self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"detail": "Method not allowed."})

    def do_PATCH(self) -> None:
        self._send_json(HTTPStatus.METHOD_NOT_ALLOWED, {"detail": "Method not allowed."})

    def do_POST(self) -> None:
        if self.path != "/webhook/deploy":
            self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Not found."})
            return

        content_length = int(self.headers.get("Content-Length", "0") or "0")
        if content_length <= 0 or content_length > MAX_BODY_BYTES:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"detail": "Invalid request body size."},
            )
            return

        raw_body = self.rfile.read(content_length)
        secret = os.environ.get("WEBHOOK_SECRET", "")
        sig_header = self.headers.get("X-Hub-Signature-256")

        if not verify_hmac_signature(secret, raw_body, sig_header):
            logger.warning(
                "Rejected webhook request with invalid or missing signature."
            )
            self._send_json(
                HTTPStatus.UNAUTHORIZED, {"detail": "Invalid signature."}
            )
            return

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception:
            self._send_json(
                HTTPStatus.BAD_REQUEST, {"detail": "Malformed JSON payload."}
            )
            return

        expected_repo = os.environ.get(
            "GITHUB_REPOSITORY", "git-InteleraAI/IDM_CRM"
        )
        valid, result_or_err = validate_deploy_payload(
            payload, expected_repo=expected_repo
        )
        if not valid:
            logger.warning("Rejected webhook payload: %s", result_or_err)
            self._send_json(
                HTTPStatus.FORBIDDEN, {"detail": result_or_err}
            )
            return

        commit_sha = result_or_err
        payload_digest = hashlib.sha256(raw_body).hexdigest()

        if not _deploy_lock.acquire(blocking=False):
            self._send_json(
                HTTPStatus.CONFLICT,
                {"detail": "CONFLICT: A deployment is already in progress."},
            )
            return

        store = None
        payload_recorded = False
        worker_started = False
        lock_held = True

        try:
            store = self._get_replay_store()

            if not store.check_and_record(payload_digest, commit_sha):
                _deploy_lock.release()
                lock_held = False
                logger.warning(
                    "Rejected replayed webhook payload for commit %s",
                    commit_sha,
                )
                self._send_json(
                    HTTPStatus.CONFLICT,
                    {"detail": "Duplicate/replayed webhook payload rejected."},
                )
                return

            payload_recorded = True
            state_file = os.environ.get(
                "DEPLOY_STATE_FILE", "/opt/idm_crm/.deploy_state"
            )

            if is_already_deployed(state_file, commit_sha):
                _deploy_lock.release()
                lock_held = False
                logger.info(
                    "Commit %s is already deployed; skipping.", commit_sha
                )
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "status": "already_deployed",
                        "commit_sha": commit_sha,
                        "message": "Commit SHA is already deployed.",
                    },
                )
                return

            script_path = os.environ.get(
                "DEPLOY_SCRIPT_PATH", "/opt/idm_crm/scripts/deploy.sh"
            )
            use_sudo = (
                os.environ.get("WEBHOOK_USE_SUDO", "false").lower() == "true"
            )

            worker = threading.Thread(
                target=run_deployment_background,
                args=(
                    script_path,
                    commit_sha,
                    use_sudo,
                    payload_digest,
                    store,
                ),
                name=f"deploy-{commit_sha[:12]}",
                daemon=True,
            )
            worker.start()
            worker_started = True

        except Exception:
            logger.exception(
                "Could not start deployment for commit %s", commit_sha
            )
            if not worker_started:
                if payload_recorded and store is not None:
                    try:
                        store.remove(payload_digest)
                    except Exception:
                        logger.exception(
                            "Could not remove replay record for %s",
                            commit_sha,
                        )
                if lock_held:
                    _deploy_lock.release()
                    lock_held = False

            self._send_json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"detail": "Could not start deployment."},
            )
            return

        logger.info(
            "Accepted background deployment request for commit %s",
            commit_sha,
        )
        try:
            self._send_json(
                HTTPStatus.ACCEPTED,
                {
                    "status": "accepted",
                    "commit_sha": commit_sha,
                    "message": "Deployment accepted and running in the background.",
                },
            )
        except OSError:
            logger.info(
                "Webhook client disconnected after deployment was accepted: %s",
                commit_sha,
            )


def main() -> None:
    host = os.environ.get("WEBHOOK_HOST", "0.0.0.0")
    port = int(os.environ.get("WEBHOOK_PORT", "9000"))
    server = ThreadingHTTPServer((host, port), WebhookHandler)
    logger.info("Webhook server listening on %s:%s", host, port)
    server.serve_forever()


if __name__ == "__main__":
    main()
