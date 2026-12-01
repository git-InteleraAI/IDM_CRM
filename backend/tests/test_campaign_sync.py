import uuid
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_admin
from app.main import app
from app.services.google_sheets_service import (
    GoogleSheetsError,
    GoogleSheetsService,
    REQUIRED_CANONICAL_FIELDS,
    detect_header_row,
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


# ============================================================================
# 5. ENHANCED HEADER DETECTION, ALIASES, WORKSHEET & SCHEDULER TESTS
# ============================================================================

def _build_sync_service_with_mock_sheets(
    campaign_row: dict,
    metadata: dict,
    worksheet_rows: list,
    existing_ids: list[str] | None = None,
):
    service = LeadSyncService.__new__(LeadSyncService)
    mock_db = MagicMock()
    service.db = mock_db
    service.google = MagicMock()
    service.google.extract_spreadsheet_details.side_effect = (
        GoogleSheetsService.extract_spreadsheet_details
    )
    service.google.get_spreadsheet_metadata.return_value = metadata
    service.google.get_worksheet_data.return_value = worksheet_rows

    # Mock RPC lock acquire/release
    mock_db.rpc.return_value.execute.return_value.data = True

    def table_side_effect(table_name: str):
        tbl = MagicMock()
        if table_name == "campaigns":
            tbl.select.return_value.eq.return_value.single.return_value.execute.return_value.data = campaign_row
        elif table_name == "sync_logs":
            tbl.insert.return_value.execute.return_value.data = [{"id": "log-1"}]
        elif table_name == "leads":
            existing_rows = [{"source_lead_id": sid} for sid in (existing_ids or [])]
            tbl.select.return_value.eq.return_value.in_.return_value.execute.return_value.data = existing_rows
        return tbl

    mock_db.table.side_effect = table_side_effect
    return service, mock_db


def test_extract_spreadsheet_details_supports_fragment_and_query_gid():
    frag = GoogleSheetsService.extract_spreadsheet_details(
        "https://docs.google.com/spreadsheets/d/sheet123/edit#gid=987654"
    )
    assert frag["spreadsheet_id"] == "sheet123"
    assert frag["worksheet_gid"] == "987654"

    qry = GoogleSheetsService.extract_spreadsheet_details(
        "https://docs.google.com/spreadsheets/d/sheet123/edit?gid=112233"
    )
    assert qry["worksheet_gid"] == "112233"


def test_sync_campaign_valid_expected_headers_and_duplicate_prevention():
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "Black Friday Sales",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-bf/edit#gid=0",
        "spreadsheet_id": "sheet-bf",
        "worksheet_gid": "0",
        "clients": {"status": "active"},
    }
    metadata = {"sheets": [{"properties": {"sheetId": 0, "title": "Leads"}}]}
    rows = [
        ["id", "full_name", "phone_number", "email", "created_time"],
        ["L-1", "Aarav", "9999900001", "aarav@example.com", "2026-11-20T10:00:00Z"],
        ["L-2", "Priya", "9999900002", "priya@example.com", "2026-11-21T10:00:00Z"],
        ["L-2", "Priya Duplicate", "9999900002", "priya@example.com", "2026-11-21T10:00:00Z"],
    ]

    service, mock_db = _build_sync_service_with_mock_sheets(
        campaign_row, metadata, rows, existing_ids=["L-1"]
    )
    result = service.sync_campaign(campaign_id, trigger_type="scheduled")

    assert result["success"] is True
    assert result["created_count"] == 1  # L-2
    assert result["updated_count"] == 1  # L-1 already existed; duplicate L-2 collapsed
    assert result["worksheet"] == "Leads"


def test_sync_campaign_headers_with_whitespace_capitalization_and_aliases():
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "VASTU LEADS CAMPINGS",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-vastu/edit#gid=222",
        "spreadsheet_id": "sheet-vastu",
        "worksheet_gid": None,  # Should resolve from #gid=222 in sheet_url
        "clients": {"status": "active"},
    }
    metadata = {
        "sheets": [
            {"properties": {"sheetId": 0, "title": "Summary"}},
            {"properties": {"sheetId": 222, "title": "Vastu Leads"}},
        ]
    }
    rows = [
        ["  Lead ID  ", " CUSTOMER NAME ", "Mobile No", " Email ID ", "Submitted At"],
        ["V-101", "Rohan", "+91 9876543210", "rohan@example.com", "2026-11-25T12:00:00Z"],
    ]

    service, _ = _build_sync_service_with_mock_sheets(campaign_row, metadata, rows)
    result = service.sync_campaign(campaign_id, trigger_type="scheduled")

    assert result["success"] is True
    assert result["worksheet"] == "Vastu Leads"
    assert result["created_count"] == 1


def test_sync_campaign_detects_header_row_below_banner():
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "Banner Sheet Campaign",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-banner/edit",
        "spreadsheet_id": "sheet-banner",
        "worksheet_gid": None,
        "clients": {"status": "active"},
    }
    metadata = {"sheets": [{"properties": {"sheetId": 0, "title": "Sheet1"}}]}
    rows = [
        ["VASTU LEADS CAMPAIGN - NOVEMBER 2026"],
        [],
        ["id", "full_name", "phone_number", "email", "created_time"],
        ["B-1", "Meera", "9811111111", "meera@example.com", "2026-11-26T09:00:00Z"],
    ]

    idx, headers, missing = detect_header_row(rows)
    assert idx == 2
    assert missing == []
    assert headers[0] == "id"

    service, _ = _build_sync_service_with_mock_sheets(campaign_row, metadata, rows)
    result = service.sync_campaign(campaign_id, trigger_type="manual")
    assert result["success"] is True
    assert result["created_count"] == 1
    assert result["skipped_invalid_rows"] == 1
    assert result["total_sheet_data_rows"] == 2


def test_sync_campaign_incorrect_worksheet_gid_raises_diagnostic():
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "Wrong Tab Campaign",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-x/edit#gid=999999",
        "spreadsheet_id": "sheet-x",
        "worksheet_gid": "999999",
        "clients": {"status": "active"},
    }
    metadata = {"sheets": [{"properties": {"sheetId": 0, "title": "Sheet1"}}]}
    service, _ = _build_sync_service_with_mock_sheets(campaign_row, metadata, [])

    with pytest.raises(ValueError, match="gid=999999") as exc_info:
        service.sync_campaign(campaign_id, trigger_type="scheduled")
    assert "Available worksheets" in str(exc_info.value)


def test_sync_campaign_missing_required_headers_preserves_leads_and_gives_diagnostics():
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "Broken Headers Campaign",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-bad/edit",
        "spreadsheet_id": "sheet-bad",
        "worksheet_gid": None,
        "clients": {"status": "active"},
    }
    metadata = {"sheets": [{"properties": {"sheetId": 0, "title": "Sheet1"}}]}
    rows = [
        ["Notes", "Budget"],
        ["Call tomorrow", "50000"],
    ]

    service, mock_db = _build_sync_service_with_mock_sheets(campaign_row, metadata, rows)

    with pytest.raises(ValueError) as exc_info:
        service.sync_campaign(campaign_id, trigger_type="scheduled")

    msg = str(exc_info.value)
    assert "Missing required spreadsheet headers: created_time, email, full_name, id, phone_number" in msg
    assert "Spreadsheet ID: 'sheet-bad'" in msg
    assert "Worksheet: 'Sheet1'" in msg
    assert "Detected headers: [Notes, Budget]" in msg
    # Existing leads must never be deleted on validation failure
    for call in mock_db.table.call_args_list:
        assert call.args[0] != "leads"


def test_scheduler_isolates_failures_and_applies_backoff():
    from app.services import scheduler_service

    scheduler_service.reset_scheduler_failure_state()
    camp_fail = {
        "id": "camp-fail",
        "name": "Failing Campaign",
        "status": "active",
        "client_id": "c-1",
        "last_synced_at": None,
        "created_at": "2026-11-01T00:00:00+00:00",
        "sync_interval_minutes": 5,
    }
    camp_ok = {
        "id": "camp-ok",
        "name": "Black Friday Sales",
        "status": "active",
        "client_id": "c-1",
        "last_synced_at": None,
        "created_at": "2026-11-01T00:00:00+00:00",
        "sync_interval_minutes": 5,
    }

    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
        camp_fail,
        camp_ok,
    ]

    def sync_side_effect(cid, trigger_type="scheduled"):
        if cid == "camp-fail":
            raise ValueError("Missing required spreadsheet headers: id")
        return {"created_count": 2, "updated_count": 0}

    with (
        patch("app.services.scheduler_service.get_supabase_admin_client", return_value=mock_db),
        patch("app.services.scheduler_service.LeadSyncService") as mock_sync_cls,
    ):
        mock_sync_cls.return_value.sync_campaign.side_effect = sync_side_effect

        # First run: both attempted; camp-ok succeeds despite camp-fail raising ValueError
        scheduler_service.run_due_campaign_syncs()
        called_ids_run1 = [c.args[0] for c in mock_sync_cls.return_value.sync_campaign.call_args_list]
        assert called_ids_run1 == ["camp-fail", "camp-ok"]

        # Second run immediately (simulating 60s poll): camp-fail is in backoff and skipped
        mock_sync_cls.return_value.sync_campaign.reset_mock()
        scheduler_service.run_due_campaign_syncs()
        called_ids_run2 = [c.args[0] for c in mock_sync_cls.return_value.sync_campaign.call_args_list]
        assert called_ids_run2 == ["camp-ok"]

    scheduler_service.reset_scheduler_state()


# ============================================================================
# 6. LOCK COORDINATION & SCHEDULER LIFECYCLE TESTS
# ============================================================================

def test_lock_acquisition_token_ownership_and_release_on_header_failure():
    """Verify acquire passes lease=900 and release uses exact lock_token even on ValueError."""
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "Header Fail With Lock",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-lock/edit",
        "spreadsheet_id": "sheet-lock",
        "worksheet_gid": None,
        "clients": {"status": "active"},
    }
    metadata = {"sheets": [{"properties": {"sheetId": 0, "title": "Sheet1"}}]}
    rows = [["OnlyWrongHeader"]]

    service, mock_db = _build_sync_service_with_mock_sheets(campaign_row, metadata, rows)

    with pytest.raises(ValueError, match="Missing required spreadsheet headers"):
        service.sync_campaign(campaign_id, trigger_type="scheduled")

    rpc_calls = mock_db.rpc.call_args_list
    assert len(rpc_calls) == 2
    assert rpc_calls[0].args[0] == "acquire_campaign_sync_lock"
    assert rpc_calls[0].args[1]["p_campaign_id"] == campaign_id
    assert rpc_calls[0].args[1]["p_lease_seconds"] == 900
    acquired_token = rpc_calls[0].args[1]["p_lock_token"]

    assert rpc_calls[1].args[0] == "release_campaign_sync_lock"
    assert rpc_calls[1].args[1]["p_campaign_id"] == campaign_id
    assert rpc_calls[1].args[1]["p_lock_token"] == acquired_token


def test_active_lock_protection_does_not_release_other_process_lock():
    """When another process/instance holds the DB lock, sync raises RuntimeError without releasing it."""
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "All Campaigns",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-all/edit",
        "spreadsheet_id": "sheet-all",
        "worksheet_gid": None,
        "clients": {"status": "active"},
    }
    service, mock_db = _build_sync_service_with_mock_sheets(campaign_row, {}, [])
    mock_db.rpc.return_value.execute.return_value.data = False  # Lock already held

    with pytest.raises(RuntimeError, match="already running"):
        service.sync_campaign(campaign_id, trigger_type="manual")

    rpc_calls = mock_db.rpc.call_args_list
    assert len(rpc_calls) == 1
    assert rpc_calls[0].args[0] == "acquire_campaign_sync_lock"


def test_scheduler_lock_contention_suppresses_repeated_warnings_and_preserves_backoff(caplog):
    """
    Simulates shared Localhost/Render lock contention:
    - First skip logs a warning.
    - Subsequent 60s polls suppress identical warning spam.
    - Failure backoff is NOT updated for lock skips.
    - Other campaigns continue syncing independently.
    - Normal logging resumes after lock is released and sync succeeds.
    """
    from app.services import scheduler_service

    scheduler_service.reset_scheduler_state()
    camp_locked = {
        "id": "camp-locked",
        "name": "All Campaigns",
        "status": "active",
        "client_id": "c-1",
        "last_synced_at": None,
        "created_at": "2026-11-01T00:00:00+00:00",
        "sync_interval_minutes": 5,
    }
    camp_free = {
        "id": "camp-free",
        "name": "Black Friday Sales",
        "status": "active",
        "client_id": "c-1",
        "last_synced_at": None,
        "created_at": "2026-11-01T00:00:00+00:00",
        "sync_interval_minutes": 5,
    }

    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
        camp_locked,
        camp_free,
    ]

    lock_held = {"active": True}

    def sync_side_effect(cid, trigger_type="scheduled"):
        if cid == "camp-locked" and lock_held["active"]:
            raise RuntimeError("A synchronization is already running for this campaign.")
        return {"created_count": 1, "updated_count": 0}

    with (
        patch("app.services.scheduler_service.get_supabase_admin_client", return_value=mock_db),
        patch("app.services.scheduler_service.LeadSyncService") as mock_sync_cls,
        caplog.at_level("WARNING", logger="uvicorn.error"),
    ):
        mock_sync_cls.return_value.sync_campaign.side_effect = sync_side_effect

        # Poll 1: initial lock contention -> 1 warning, camp-free still syncs
        scheduler_service.run_due_campaign_syncs()
        warnings_after_1 = [r for r in caplog.records if "Sync skipped for campaign All Campaigns" in r.message]
        assert len(warnings_after_1) == 1
        assert "camp-locked" not in scheduler_service._campaign_failure_state

        # Poll 2: still locked -> NO additional warning spam, still attempted (not in failure backoff)
        scheduler_service.run_due_campaign_syncs()
        warnings_after_2 = [r for r in caplog.records if "Sync skipped for campaign All Campaigns" in r.message]
        assert len(warnings_after_2) == 1
        assert "camp-locked" not in scheduler_service._campaign_failure_state

        # Lock released by other instance -> camp-locked succeeds and clears contention state
        lock_held["active"] = False
        scheduler_service.run_due_campaign_syncs()
        assert "camp-locked" not in scheduler_service._campaign_lock_contention

    scheduler_service.reset_scheduler_state()


def test_scheduler_startup_and_shutdown_lifecycle():
    """Verify single job registration, clean shutdown, and state cleanup without touching DB locks."""
    from app.services import scheduler_service

    scheduler_service.stop_scheduler()
    scheduler_service._campaign_lock_contention.add("camp-1")
    scheduler_service._campaign_failure_state["camp-2"] = {"consecutive_failures": 1}

    scheduler_service.start_scheduler()
    assert scheduler_service.scheduler.running is True
    jobs = scheduler_service.scheduler.get_jobs()
    assert [j.id for j in jobs] == ["campaign_auto_sync"]

    # Calling start_scheduler again must not register duplicate jobs
    scheduler_service.start_scheduler()
    assert len(scheduler_service.scheduler.get_jobs()) == 1

    # Shutdown clears in-memory contention/failure state cleanly
    scheduler_service.stop_scheduler()
    assert scheduler_service.scheduler.running is False
    assert scheduler_service._campaign_lock_contention == set()
    assert scheduler_service._campaign_failure_state == {}


# ============================================================================
# 7. ONE HOME DESIGNS SPREADSHEET FORMAT & ISO OFFSET TIMESTAMP TESTS
# ============================================================================

def test_parse_created_time_preserves_timezone_offsets_and_never_defaults_to_today():
    from app.services.lead_sync_service import parse_created_time

    assert parse_created_time("2026-11-30T23:00:05-05:00") == "2026-11-30T23:00:05-05:00"
    assert parse_created_time("  2026-11-30T23:00:05-05:00  ") == "2026-11-30T23:00:05-05:00"
    assert parse_created_time("2026-11-30T10:00:00Z") == "2026-11-30T10:00:00+00:00"
    assert parse_created_time("2026-11-30T10:00:00") == "2026-11-30T10:00:00+00:00"
    assert parse_created_time("not-a-date") is None
    assert parse_created_time("") is None
    assert parse_created_time(None) is None


def test_one_home_row_18_header_records_above_and_below_and_meta_test_lead():
    """
    Reproduces the One Home Designs workbook structure:
    - Rows 1-17: 17 lead records before the header (including far-right header-like labels in some rows)
    - Row 18 (index 17): actual 20-column header row
    - Row 19 (index 18): Meta test lead with dummy values (must be preserved, not discarded)
    - Row 20 (index 19): regular lead record after the header
    - Empty rows skipped, repeated sync prevents duplicates.
    """
    headers_row_18 = [
        "id",
        "created_time",
        "ad_id",
        "ad_name",
        "adset_id",
        "adset_name",
        "campaign_id",
        "campaign_name",
        "form_id",
        "form_name",
        "is_organic",
        "platform",
        "when_will_your_home_be_ready_for_interiors?",
        "what_type_of_property_do_you_own?",
        "what_is_your_planned_interior_budget?",
        "full_name",
        "phone_number",
        "email",
        "lead_status",
        "Priority",
    ]

    rows = []
    # Rows 1-17 (indices 0-16): 17 lead records above the header
    for i in range(1, 18):
        row = [
            f"l:1000000000000{i:02d}",
            f"2026-11-29T10:{i:02d}:00-05:00",
            f"ad_{i}",
            f"Ad Name {i}",
            f"adset_{i}",
            f"Adset Name {i}",
            "camp_oh_1",
            "One Home Interiors",
            "form_oh_1",
            "One Home Lead Form",
            "false",
            "fb" if i % 2 == 0 else "ig",
            "Within 3 months",
            "3 BHK Apartment",
            "10L - 15L",
            f"Customer {i}",
            f"p:+9198765432{i:02d}",
            f"customer{i}@example.com",
            # Inject header-like labels in far-right columns on row 3 & 7 to test false-header rejection
            "lead_status" if i in (3, 7) else "new",
            "Priority" if i in (3, 7) else "High",
        ]
        rows.append(row)

    # Row 18 (index 17): actual header row
    rows.append(headers_row_18)

    # Row 19 (index 18): Meta test lead (must NOT be discarded)
    rows.append([
        "l:999999999999999",
        "2026-11-30T23:00:05-05:00",
        "ad_test",
        "Test Ad",
        "adset_test",
        "Test Adset",
        "camp_oh_1",
        "One Home Interiors",
        "form_oh_1",
        "One Home Lead Form",
        "false",
        "fb",
        "Immediate",
        "Villa",
        "25L+",
        "<test lead: dummy data for full_name>",
        "p:+15550000000",
        "test@meta.com",
        "new",
        "Medium",
    ])

    # Empty row (must be skipped)
    rows.append([])

    # Row 20 (index 20): lead record below the header
    rows.append([
        "l:200000000000020",
        "2026-11-30T23:00:05-05:00",
        "ad_20",
        "Ad Name 20",
        "adset_20",
        "Adset Name 20",
        "camp_oh_1",
        "One Home Interiors",
        "form_oh_1",
        "One Home Lead Form",
        "true",
        "ig",
        "Within 6 months",
        "2 BHK",
        "5L - 10L",
        "Sneha Iyer",
        "p:+919988776655",
        "sneha@example.com",
        "qualified",
        "High",
    ])

    # 1. Header detection must find index 17 (Excel row 18), rejecting far-right labels in rows 3 & 7
    header_idx, detected_headers, missing = detect_header_row(rows)
    assert header_idx == 17
    assert missing == []
    assert detected_headers == headers_row_18

    # 2. Full sync must import all 19 records (17 above + Meta test lead + 1 below)
    campaign_id = str(uuid.uuid4())
    campaign_row = {
        "id": campaign_id,
        "name": "One Home Designs",
        "status": "active",
        "client_id": str(uuid.uuid4()),
        "sheet_url": "https://docs.google.com/spreadsheets/d/sheet-oh/edit#gid=555",
        "spreadsheet_id": "sheet-oh",
        "worksheet_gid": "555",
        "clients": {"status": "active"},
    }
    metadata = {
        "sheets": [
            {"properties": {"sheetId": 555, "title": "CRM form leads"}},
            {"properties": {"sheetId": 999, "title": "Sheet2"}},
        ]
    }

    service, mock_db = _build_sync_service_with_mock_sheets(campaign_row, metadata, rows)

    upserted_batches = []
    original_table = mock_db.table.side_effect

    def capture_table(table_name: str):
        tbl = original_table(table_name)
        if table_name == "leads":
            def capture_upsert(batch, on_conflict=None):
                upserted_batches.append((batch, on_conflict))
                return MagicMock()
            tbl.upsert.side_effect = capture_upsert
        return tbl

    mock_db.table.side_effect = capture_table

    result = service.sync_campaign(campaign_id, trigger_type="manual")

    assert result["success"] is True
    assert result["worksheet"] == "CRM form leads"
    assert result["created_count"] == 19
    assert result["updated_count"] == 0
    assert result["skipped_test_leads"] == 0
    assert result["skipped_invalid_rows"] == 0

    all_upserted = [lead for batch, _ in upserted_batches for lead in batch]
    assert len(all_upserted) == 19
    assert all(on_conflict == "campaign_id,source_lead_id" for _, on_conflict in upserted_batches)

    # Verify Meta test lead on row 19 was preserved
    meta_test = next(l for l in all_upserted if l["source_lead_id"] == "l:999999999999999")
    assert meta_test["email"] == "test@meta.com"
    assert meta_test["created_time"] == "2026-11-30T23:00:05-05:00"

    # Verify row 20 optional fields & raw_data client-specific answers
    sneha = next(l for l in all_upserted if l["source_lead_id"] == "l:200000000000020")
    assert sneha["full_name"] == "Sneha Iyer"
    assert sneha["phone_number"] == "+919988776655"
    assert sneha["email"] == "sneha@example.com"
    assert sneha["created_time"] == "2026-11-30T23:00:05-05:00"
    assert sneha["meta_campaign_id"] == "camp_oh_1"
    assert sneha["meta_campaign_name"] == "One Home Interiors"
    assert sneha["source_status"] == "qualified"
    assert sneha["priority"] == "High"
    assert sneha["raw_data"]["is_organic"] == "true"
    assert sneha["raw_data"]["when_will_your_home_be_ready_for_interiors?"] == "Within 6 months"
    assert sneha["raw_data"]["what_type_of_property_do_you_own?"] == "2 BHK"
    assert sneha["raw_data"]["what_is_your_planned_interior_budget?"] == "5L - 10L"

    # Verify repeated sync with all 19 IDs already existing: 0 created, 19 updated, no duplicates
    all_ids = [l["source_lead_id"] for l in all_upserted]
    service2, _ = _build_sync_service_with_mock_sheets(
        campaign_row, metadata, rows, existing_ids=all_ids
    )
    result2 = service2.sync_campaign(campaign_id, trigger_type="scheduled")
    assert result2["created_count"] == 0
    assert result2["updated_count"] == 19


def test_detect_header_row_rejects_shifted_far_right_complete_header_copy():
    """
    Regression test for real One Home workbook structure where rows 2-17 contain
    lead data in cols A-S AND a shifted copy of all 20 header names in far-right
    columns (e.g. cols 34-53), while row 18 has the real header starting at col 0.
    """
    real_headers = [
        "id", "created_time", "ad_id", "ad_name", "adset_id", "adset_name",
        "campaign_id", "campaign_name", "form_id", "form_name", "is_organic",
        "platform", "when_will_your_home_be_ready_for_interiors?",
        "what_type_of_property_do_you_own?", "what_is_your_planned_interior_budget?",
        "full_name", "phone_number", "email", "lead_status", "Priority",
    ]
    row_with_shifted_headers = (
        ["l:1747739137328822", "2026-11-29T22:10:07-05:00", "ad_1", "Ad"]
        + ["data"] * 30
        + real_headers
    )
    rows = [
        ["l:1443926111056050", "2026-11-30T23:00:05-05:00"],
        row_with_shifted_headers,
    ] + [["l:100", "2026-11-28T10:00:00-05:00"] for _ in range(15)] + [
        real_headers,
        ["l:1618954659332421", "2026-11-17T12:50:25-05:00", "", "", "", "", "", "", "", "", "", "", "", "", "", "<test lead>", "p:+1555", "test@meta.com"],
    ]

    idx, headers, missing = detect_header_row(rows)
    assert idx == 17
    assert missing == []
    assert headers == real_headers




