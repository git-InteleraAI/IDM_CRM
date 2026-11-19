import uuid
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_admin
from app.main import app
from app.services.google_sheets_service import (
    GoogleSheetsError,
    REQUIRED_CANONICAL_FIELDS,
    normalize_header,
)
from app.services.lead_sync_service import (
    LeadSyncService,
    is_dummy_test_lead,
    map_sheet_row,
)


@pytest.fixture
def admin_client():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": str(uuid.uuid4()),
        "role": "admin",
        "email": "admin@intelera.com",
    }
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


# ============================================================================
# 1. HEADER NORMALIZATION & MAPPING TESTS
# ============================================================================

def test_normalize_header():
    assert normalize_header("Full Name") == "full_name"
    assert normalize_header("ID") == "id"
    assert normalize_header("phone_number") == "phone_number"
    assert normalize_header("Phone Number") == "phone_number"
    assert normalize_header("Email: ") == "email"
    assert normalize_header("Created-Time") == "created_time"
    assert normalize_header(None) == ""


def test_required_canonical_fields_coverage():
    for req in ("id", "full_name", "phone_number", "email", "created_time"):
        assert req in REQUIRED_CANONICAL_FIELDS


def test_map_sheet_row_canonical_normalization():
    headers = ["ID", "Full Name", "Phone Number", "Email", "Created Time", "City"]
    values = ["lead_123", "Jane Doe", "+91 9876543210", "jane@example.com", "2026-11-16T10:00:00Z", "Bangalore"]
    campaign_id = str(uuid.uuid4())

    mapped = map_sheet_row(headers, values, campaign_id)
    assert mapped is not None
    assert mapped["source_lead_id"] == "lead_123"
    assert mapped["full_name"] == "Jane Doe"
    assert mapped["phone_number"] == "+91 9876543210"
    assert mapped["email"] == "jane@example.com"
    assert mapped["created_time"] == "2026-11-16T10:00:00+00:00"
    assert mapped["area"] == "Bangalore"


def test_map_sheet_row_area_fallbacks():
    campaign_id = str(uuid.uuid4())
    headers = ["id", "full_name", "phone_number", "email", "created_time", "Location Preference"]
    values = ["lead_456", "John Smith", "9876543210", "john@example.com", "2026-11-16T10:00:00Z", "Whitefield"]

    mapped = map_sheet_row(headers, values, campaign_id)
    assert mapped is not None
    assert mapped["area"] == "Whitefield"


def test_client_managed_fields_omitted_from_upsert():
    """Ensure client-managed workflow fields are NEVER included in mapped lead payload."""
    headers = ["id", "full_name", "phone_number", "email", "created_time"]
    values = ["lead_789", "Alice", "1234567890", "alice@test.com", "2026-11-16T10:00:00Z"]
    campaign_id = str(uuid.uuid4())

    mapped = map_sheet_row(headers, values, campaign_id)
    assert mapped is not None

    client_managed_keys = {
        "workflow_status",
        "call_done_date",
        "response",
        "comments",
        "reviewed_at",
    }
    for key in client_managed_keys:
        assert key not in mapped, f"Client-managed field '{key}' must not be in sync payload"


def test_dummy_lead_detection():
    assert is_dummy_test_lead({"full_name": "<test lead: Dummy User>"})
    assert is_dummy_test_lead({"email": "test@meta.com"})
    assert is_dummy_test_lead({"contact_email": "TEST@meta.com "})
    assert not is_dummy_test_lead({"full_name": "Real Lead", "email": "real@example.com"})


# ============================================================================
# 2. INACTIVE CLIENT REJECTION TESTS
# ============================================================================

def test_sync_campaign_rejects_inactive_client():
    service = LeadSyncService.__new__(LeadSyncService)
    mock_db = MagicMock()
    service.db = mock_db
    service.google = MagicMock()

    campaign_id = str(uuid.uuid4())
    # Return active campaign but inactive client
    mock_db.table.return_value.select.return_value.eq.return_value.single.return_value.execute.return_value.data = {
        "id": campaign_id,
        "name": "Summer Promo",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/abc/edit",
        "spreadsheet_id": "abc",
        "worksheet_gid": None,
        "clients": {"status": "inactive"},
    }

    with pytest.raises(ValueError, match="inactive client"):
        service.sync_campaign(campaign_id, trigger_type="manual")


def test_sync_campaign_rejects_inactive_campaign():
    service = LeadSyncService.__new__(LeadSyncService)
    mock_db = MagicMock()
    service.db = mock_db
    service.google = MagicMock()

    campaign_id = str(uuid.uuid4())
    mock_db.table.return_value.select.return_value.eq.return_value.single.return_value.execute.return_value.data = {
        "id": campaign_id,
        "name": "Draft Promo",
        "status": "draft",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/abc/edit",
        "spreadsheet_id": "abc",
        "worksheet_gid": None,
        "clients": {"status": "active"},
    }

    with pytest.raises(ValueError, match="Only active campaigns"):
        service.sync_campaign(campaign_id, trigger_type="manual")


# ============================================================================
# 3. MANUAL SYNC ENDPOINT TESTS
# ============================================================================

def test_manual_sync_endpoint_inactive_client(admin_client):
    campaign_id = str(uuid.uuid4())
    with patch("app.api.routes.admin_sync.LeadSyncService") as mock_service_cls:
        instance = mock_service_cls.return_value
        instance.sync_campaign.side_effect = ValueError(
            "Cannot synchronize a campaign belonging to an inactive client."
        )

        response = admin_client.post(f"/api/admin/campaigns/{campaign_id}/sync")
        assert response.status_code == 400
        assert "inactive client" in response.json()["detail"]


def test_manual_sync_endpoint_lock_conflict(admin_client):
    campaign_id = str(uuid.uuid4())
    with patch("app.api.routes.admin_sync.LeadSyncService") as mock_service_cls:
        instance = mock_service_cls.return_value
        instance.sync_campaign.side_effect = RuntimeError(
            "A synchronization is already running for this campaign."
        )

        response = admin_client.post(f"/api/admin/campaigns/{campaign_id}/sync")
        assert response.status_code == 409
        assert "already running" in response.json()["detail"]


def test_manual_sync_endpoint_google_sheets_permission_error(admin_client):
    campaign_id = str(uuid.uuid4())
    with patch("app.api.routes.admin_sync.LeadSyncService") as mock_service_cls:
        instance = mock_service_cls.return_value
        instance.sync_campaign.side_effect = GoogleSheetsError(
            "Access denied. Share this spreadsheet with the Google service-account email as Viewer."
        )

        response = admin_client.post(f"/api/admin/campaigns/{campaign_id}/sync")
        assert response.status_code == 403
        assert "Access denied" in response.json()["detail"]


# ============================================================================
# 4. PRE-FLIGHT VERIFY-SHEET ENDPOINT TESTS
# ============================================================================

def test_verify_sheet_endpoint_success(admin_client):
    with patch("app.api.routes.admin_sync.GoogleSheetsService") as mock_gss_cls:
        instance = mock_gss_cls.return_value
        instance.test_connection.return_value = {
            "success": True,
            "spreadsheet_title": "Test Leads",
            "spreadsheet_id": "test_sheet_id",
            "service_account_email": "sa@intelera.iam.gserviceaccount.com",
            "worksheets": [{"title": "Sheet1", "gid": "0", "index": 0}],
            "selected_worksheet": "Sheet1",
            "selected_gid": "0",
            "total_rows_including_header": 50,
            "headers": ["ID", "Full Name", "Phone Number", "Email", "Created Time"],
            "sample_rows": [],
            "valid_headers": True,
            "missing_headers": [],
        }

        response = admin_client.post(
            "/api/admin/campaigns/verify-sheet",
            json={"sheet_url": "https://docs.google.com/spreadsheets/d/test_sheet_id/edit"},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["valid_headers"] is True
        assert data["spreadsheet_title"] == "Test Leads"


def test_verify_sheet_endpoint_missing_columns(admin_client):
    with patch("app.api.routes.admin_sync.GoogleSheetsService") as mock_gss_cls:
        instance = mock_gss_cls.return_value
        instance.test_connection.return_value = {
            "success": True,
            "spreadsheet_title": "Incomplete Sheet",
            "spreadsheet_id": "test_sheet_id",
            "service_account_email": "sa@intelera.iam.gserviceaccount.com",
            "worksheets": [{"title": "Sheet1", "gid": "0", "index": 0}],
            "selected_worksheet": "Sheet1",
            "selected_gid": "0",
            "total_rows_including_header": 10,
            "headers": ["Name", "Notes"],
            "sample_rows": [],
            "valid_headers": False,
            "missing_headers": ["created_time", "email", "id", "phone_number"],
        }

        response = admin_client.post(
            "/api/admin/campaigns/verify-sheet",
            json={"sheet_url": "https://docs.google.com/spreadsheets/d/test_sheet_id/edit"},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["valid_headers"] is False
        assert "email" in data["missing_headers"]


def test_verify_sheet_endpoint_access_denied(admin_client):
    with patch("app.api.routes.admin_sync.GoogleSheetsService") as mock_gss_cls:
        instance = mock_gss_cls.return_value
        instance.test_connection.side_effect = GoogleSheetsError(
            "Access denied. Share this spreadsheet with the Google service-account email as Viewer."
        )

        response = admin_client.post(
            "/api/admin/campaigns/verify-sheet",
            json={"sheet_url": "https://docs.google.com/spreadsheets/d/private_sheet/edit"},
        )
        assert response.status_code == 403
        assert "Access denied" in response.json()["detail"]
