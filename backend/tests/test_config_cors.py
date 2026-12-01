import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app


def test_cors_origins_default():
    s = Settings()
    assert "http://localhost:5173" in s.CORS_ORIGINS
    assert "http://127.0.0.1:5173" in s.CORS_ORIGINS


def test_cors_origins_comma_separated_parsing():
    s = Settings(
        CORS_ORIGINS="https://idm-crm.vercel.app, https://idm-crm-preview.vercel.app"
    )
    assert s.CORS_ORIGINS == [
        "https://idm-crm.vercel.app",
        "https://idm-crm-preview.vercel.app",
    ]


def test_cors_origins_json_list_parsing():
    s = Settings(
        CORS_ORIGINS='["https://idm-crm.vercel.app", "https://preview.vercel.app"]'
    )
    assert s.CORS_ORIGINS == [
        "https://idm-crm.vercel.app",
        "https://preview.vercel.app",
    ]


def test_cors_origins_empty_string():
    s = Settings(CORS_ORIGINS="   ")
    assert s.CORS_ORIGINS == []


def test_cors_origins_list_passthrough():
    s = Settings(CORS_ORIGINS=["https://idm-crm.vercel.app"])
    assert s.CORS_ORIGINS == ["https://idm-crm.vercel.app"]


def test_cors_preflight_allowed_origin():
    client = TestClient(app)
    response = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert response.headers.get("access-control-allow-credentials") == "true"


def test_cors_preflight_disallowed_origin():
    client = TestClient(app)
    response = client.options(
        "/health",
        headers={
            "Origin": "https://malicious-site.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    # Disallowed origin should not receive access-control-allow-origin header
    assert "access-control-allow-origin" not in response.headers


def test_health_endpoint_response():
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data.get("status") == "healthy"
    assert "application" in data


def test_cors_origins_env_var_single_production_origin(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://crm.inteleraai.com")
    s = Settings()
    assert s.CORS_ORIGINS == ["https://crm.inteleraai.com"]


def test_cors_origins_env_var_comma_separated_and_trailing_slash(monkeypatch):
    monkeypatch.setenv(
        "CORS_ORIGINS",
        "https://crm.inteleraai.com/, http://localhost:5173/",
    )
    s = Settings()
    assert s.CORS_ORIGINS == [
        "https://crm.inteleraai.com",
        "http://localhost:5173",
    ]


def test_cors_origins_env_var_json_array(monkeypatch):
    monkeypatch.setenv(
        "CORS_ORIGINS",
        '["https://crm.inteleraai.com", "https://idm-crm.vercel.app"]',
    )
    s = Settings()
    assert s.CORS_ORIGINS == [
        "https://crm.inteleraai.com",
        "https://idm-crm.vercel.app",
    ]
