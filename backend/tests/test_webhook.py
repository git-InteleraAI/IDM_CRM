"""
Unit and HTTP handler tests for deploy/webhook/server.py.
Covers HMAC-SHA256 verification, persistent SQLite replay protection,
TTL expiry/cleanup, concurrent deployment locking, idempotency,
payload validation, method restrictions, and restricted sudo invocation.
"""

import hashlib
import hmac
import http.client
import importlib.util
import json
import threading
import time
from pathlib import Path
from unittest.mock import patch

WEBHOOK_PATH = Path(__file__).resolve().parents[2] / "deploy" / "webhook" / "server.py"
SPEC = importlib.util.spec_from_file_location("idm_webhook_server", WEBHOOK_PATH)
webhook_server = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(webhook_server)


def _sign(secret: str, body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def test_verify_hmac_signature_accepts_valid_and_rejects_invalid():
    secret = "super-secret-key"
    body = b'{"repository":"git-InteleraAI/IDM_CRM"}'
    valid_sig = _sign(secret, body)

    assert webhook_server.verify_hmac_signature(secret, body, valid_sig) is True
    assert webhook_server.verify_hmac_signature(secret, body, "sha256=" + "0" * 64) is False
    assert webhook_server.verify_hmac_signature(secret, body, "md5=1234") is False
    assert webhook_server.verify_hmac_signature(secret, body, None) is False
    assert webhook_server.verify_hmac_signature("", body, valid_sig) is False


def test_validate_deploy_payload_enforces_repo_branch_and_sha():
    valid_sha = "a" * 40
    ok, res = webhook_server.validate_deploy_payload(
        {"repository": "git-InteleraAI/IDM_CRM", "ref": "refs/heads/main", "commit_sha": valid_sha},
        expected_repo="git-InteleraAI/IDM_CRM",
    )
    assert ok is True
    assert res == valid_sha

    # Wrong repository
    ok, _ = webhook_server.validate_deploy_payload(
        {"repository": "attacker/evil", "ref": "refs/heads/main", "commit_sha": valid_sha},
        expected_repo="git-InteleraAI/IDM_CRM",
    )
    assert ok is False

    # Wrong branch
    ok, _ = webhook_server.validate_deploy_payload(
        {"repository": "git-InteleraAI/IDM_CRM", "ref": "refs/heads/feature", "commit_sha": valid_sha},
        expected_repo="git-InteleraAI/IDM_CRM",
    )
    assert ok is False

    # Invalid / injection attempt in commit_sha
    ok, _ = webhook_server.validate_deploy_payload(
        {"repository": "git-InteleraAI/IDM_CRM", "ref": "refs/heads/main", "commit_sha": "abc; rm -rf /"},
        expected_repo="git-InteleraAI/IDM_CRM",
    )
    assert ok is False


def test_replay_store_persists_across_restarts_and_expires(tmp_path):
    db_file = tmp_path / "replay.db"
    digest = hashlib.sha256(b"payload-1").hexdigest()
    sha = "a" * 40

    # Instance 1 records digest
    store1 = webhook_server.ReplayStore(db_file, ttl_seconds=60)
    assert store1.check_and_record(digest, sha, now=1000.0) is True
    # Duplicate within TTL rejected
    assert store1.check_and_record(digest, sha, now=1010.0) is False

    # Instance 2 (simulating process restart) still rejects duplicate
    store2 = webhook_server.ReplayStore(db_file, ttl_seconds=60)
    assert store2.check_and_record(digest, sha, now=1020.0) is False

    # After TTL expiry, entry is cleaned up and new digest accepted
    assert store2.check_and_record(digest, sha, now=1070.0) is True


def test_build_deploy_command_and_execution():
    valid_sha = "b" * 40
    assert webhook_server.build_deploy_command("/opt/idm_crm/scripts/deploy.sh", valid_sha, use_sudo=False) == [
        "/opt/idm_crm/scripts/deploy.sh",
        valid_sha,
    ]
    assert webhook_server.build_deploy_command("/opt/idm_crm/scripts/deploy.sh", valid_sha, use_sudo=True) == [
        "sudo",
        "-n",
        "/opt/idm_crm/scripts/deploy.sh",
        valid_sha,
    ]

    with patch.object(webhook_server.subprocess, "run") as mock_run:
        mock_run.return_value.returncode = 0
        ok, _ = webhook_server.run_deploy_script("/opt/idm_crm/scripts/deploy.sh", valid_sha, use_sudo=True)
        assert ok is True
        mock_run.assert_called_once()
        assert mock_run.call_args.args[0] == ["sudo", "-n", "/opt/idm_crm/scripts/deploy.sh", valid_sha]


def test_is_already_deployed_idempotency(tmp_path):
    state_file = tmp_path / ".deploy_state"
    sha = "d" * 40
    assert webhook_server.is_already_deployed(state_file, sha) is False

    state_file.write_text(f"CURRENT_SHA={sha}\nLAST_STATUS=success\n", encoding="utf-8")
    assert webhook_server.is_already_deployed(state_file, sha) is True
    assert webhook_server.is_already_deployed(state_file, "e" * 40) is False

    state_file.write_text(f"CURRENT_SHA={sha}\nLAST_STATUS=rolled_back\n", encoding="utf-8")
    assert webhook_server.is_already_deployed(state_file, sha) is False


def test_webhook_http_replay_idempotency_and_concurrency(monkeypatch, tmp_path):
    monkeypatch.setenv("WEBHOOK_SECRET", "test-secret-123")
    monkeypatch.setenv("GITHUB_REPOSITORY", "git-InteleraAI/IDM_CRM")
    monkeypatch.setenv("DEPLOY_SCRIPT_PATH", "/opt/idm_crm/scripts/deploy.sh")
    monkeypatch.setenv("WEBHOOK_USE_SUDO", "false")
    state_file = tmp_path / ".deploy_state"
    monkeypatch.setenv("DEPLOY_STATE_FILE", str(state_file))
    monkeypatch.setenv("REPLAY_DB_PATH", str(tmp_path / "replay.db"))

    server = webhook_server.ThreadingHTTPServer(("127.0.0.1", 0), webhook_server.WebhookHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        # 1. Health check GET
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        conn.request("GET", "/health")
        assert conn.getresponse().status == 200
        conn.close()

        # 2. Non-POST -> 405
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        conn.request("GET", "/webhook/deploy")
        assert conn.getresponse().status == 405
        conn.close()

        # 3. Invalid signature -> 401
        payload_bytes = json.dumps({
            "repository": "git-InteleraAI/IDM_CRM",
            "ref": "refs/heads/main",
            "commit_sha": "c" * 40,
        }).encode("utf-8")
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        conn.request(
            "POST",
            "/webhook/deploy",
            body=payload_bytes,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": "sha256=" + "f" * 64},
        )
        assert conn.getresponse().status == 401
        conn.close()

        # 4. Valid signature + valid payload -> 202 accepted
        with patch.object(webhook_server, "run_deploy_script", return_value=(True, "ok")) as mock_exec:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            conn.request(
                "POST",
                "/webhook/deploy",
                body=payload_bytes,
                headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("test-secret-123", payload_bytes)},
            )
            resp_ok = conn.getresponse()
            assert resp_ok.status == 202
            data = json.loads(resp_ok.read().decode("utf-8"))
            assert data["status"] == "accepted"

            # Wait until the background deployment releases its lock.
            assert webhook_server._deploy_lock.acquire(timeout=3)
            webhook_server._deploy_lock.release()

            mock_exec.assert_called_once()
            conn.close()

        # 5. Replay of exact same payload -> 409 Conflict
        with patch.object(webhook_server, "run_deploy_script") as mock_replay:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            conn.request(
                "POST",
                "/webhook/deploy",
                body=payload_bytes,
                headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("test-secret-123", payload_bytes)},
            )
            resp_replay = conn.getresponse()
            assert resp_replay.status == 409
            mock_replay.assert_not_called()
            conn.close()

        # 6. Already-deployed SHA with fresh payload (e.g. different field order) -> 200 already_deployed
        state_file.write_text(f"CURRENT_SHA={'c' * 40}\nLAST_STATUS=success\n", encoding="utf-8")
        fresh_payload = json.dumps({
            "commit_sha": "c" * 40,
            "ref": "refs/heads/main",
            "repository": "git-InteleraAI/IDM_CRM",
        }).encode("utf-8")
        with patch.object(webhook_server, "run_deploy_script") as mock_idem:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            conn.request(
                "POST",
                "/webhook/deploy",
                body=fresh_payload,
                headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("test-secret-123", fresh_payload)},
            )
            resp_idem = conn.getresponse()
            assert resp_idem.status == 200
            assert json.loads(resp_idem.read().decode("utf-8"))["status"] == "already_deployed"
            mock_idem.assert_not_called()
            conn.close()

        # 7. Concurrent request while deploy lock is held -> 409 Conflict
        started = threading.Event()
        release_evt = threading.Event()

        def slow_deploy(*args, **kwargs):
            started.set()
            release_evt.wait(timeout=3)
            return True, "ok"

        sha_d = "d" * 40
        p1 = json.dumps({"repository": "git-InteleraAI/IDM_CRM", "ref": "refs/heads/main", "commit_sha": sha_d}).encode("utf-8")
        p2 = json.dumps({"commit_sha": sha_d, "ref": "refs/heads/main", "repository": "git-InteleraAI/IDM_CRM"}).encode("utf-8")

        results = {}
        with patch.object(webhook_server, "run_deploy_script", side_effect=slow_deploy):
            def send_req(name, body):
                c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                c.request("POST", "/webhook/deploy", body=body, headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("test-secret-123", body)})
                results[name] = c.getresponse().status
                c.close()

            t1 = threading.Thread(target=send_req, args=("first", p1))
            t1.start()
            assert started.wait(timeout=2)
            send_req("second", p2)
            release_evt.set()
            t1.join(timeout=3)

        assert results["first"] == 202
        assert results["second"] == 409

        # Wait until the background deployment releases its lock.
        assert webhook_server._deploy_lock.acquire(timeout=3)
        webhook_server._deploy_lock.release()
    finally:
        server.shutdown()
        server.server_close()
