import io
from datetime import date
from unittest.mock import MagicMock, patch

import openpyxl
import pytest
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_admin, get_current_user
from app.main import app
from app.services.calendar_import_service import CalendarImportService


client = TestClient(app)


def _create_sample_excel(rows: list[dict]) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Schedule"
    ws.append(["Date", "Activity", "Category", "Description", "Start Time", "End Time"])

    for r in rows:
        ws.append([
            r.get("date"),
            r.get("title"),
            r.get("event_type", "shoot"),
            r.get("description", ""),
            r.get("start_time", "10:00"),
            r.get("end_time", "12:00"),
        ])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@pytest.fixture(autouse=True)
def clean_dependency_overrides():
    yield
    app.dependency_overrides.clear()


# ============================================================================
# 1. PARSING & MERGE PREVIEW SERVICE TESTS
# ============================================================================

def test_calendar_import_service_parse_valid():
    excel_bytes = _create_sample_excel([
        {
            "date": "2026-11-20",
            "title": "Ad Shoot Session",
            "event_type": "shoot",
            "description": "On-site commercial shoot",
        },
        {
            "date": "2026-11-25",
            "title": "Video Editing",
            "event_type": "editing",
            "description": "Reel cuts and color grade",
        },
    ])

    valid_rows, errors = CalendarImportService.parse_workbook(excel_bytes)
    assert len(valid_rows) == 2
    assert len(errors) == 0
    assert valid_rows[0]["title"] == "Ad Shoot Session"
    assert valid_rows[0]["event_date"] == "2026-11-20"
    assert valid_rows[0]["event_type"] == "shoot"
    assert valid_rows[1]["event_type"] == "editing"


def test_calendar_import_service_invalid_row_handling():
    excel_bytes = _create_sample_excel([
        {
            "date": "invalid-date",
            "title": "Invalid Date Event",
        },
        {
            "date": "2026-11-22",
            "title": "A",  # Title too short (<2 chars)
        },
        {
            "date": "2026-11-23",
            "title": "Valid Event",
            "start_time": "14:00",
            "end_time": "12:00",  # End before start
        },
    ])

    valid_rows, errors = CalendarImportService.parse_workbook(excel_bytes)
    assert len(valid_rows) == 0
    assert len(errors) == 3


def test_calendar_import_service_merge_logic():
    existing_events = [
        {
            "id": "existing-manual-1",
            "event_date": "2026-11-20",
            "title": "Existing Manual Shoot",
            "source": "manual",
        },
        {
            "id": "existing-imported-2",
            "event_date": "2026-11-21",
            "title": "Imported Event V1",
            "source": "excel_import",
        },
    ]

    incoming_rows = [
        {
            "row": 2,
            "event_date": "2026-11-20",
            "title": "Existing Manual Shoot",
            "event_type": "shoot",
            "description": "Attempt to overwrite manual event",
            "import_key": "2026-11-20:existing manual shoot",
        },
        {
            "row": 3,
            "event_date": "2026-11-21",
            "title": "Imported Event V1",
            "event_type": "editing",
            "description": "Updated imported event",
            "import_key": "2026-11-21:imported event v1",
        },
        {
            "row": 4,
            "event_date": "2026-11-22",
            "title": "Brand New Event",
            "event_type": "holiday",
            "description": "Office closed",
            "import_key": "2026-11-22:brand new event",
        },
    ]

    preview = CalendarImportService.generate_merge_preview(existing_events, incoming_rows, [])
    assert preview["to_insert_count"] == 1
    assert preview["to_update_count"] == 1
    assert preview["to_skip_count"] == 1

    assert preview["to_insert"][0]["title"] == "Brand New Event"
    assert preview["to_update"][0]["existing_id"] == "existing-imported-2"
    assert preview["to_skip"][0]["action"] == "skip"
    assert "Manual event protected" in preview["to_skip"][0]["reason"]


# ============================================================================
# 2. ADMIN CALENDAR API TESTS (CRUD & PERMISSIONS)
# ============================================================================

def test_list_calendar_events_unauthenticated():
    response = client.get("/api/admin/clients/c-uuid-1/calendar-events")
    assert response.status_code == 401


def test_list_calendar_events_non_admin_forbidden():
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "user-client-1",
        "role": "client",
        "client_id": "c-uuid-1",
    }
    response = client.get("/api/admin/clients/c-uuid-1/calendar-events")
    assert response.status_code == 403


def test_list_calendar_events_client_not_found():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []

    with patch("app.api.routes.admin_calendar.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/admin/clients/c-non-existent/calendar-events")
    assert response.status_code == 404
    assert "client not found" in response.json()["detail"].lower()


def test_create_calendar_event_success():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "client_calendar_events":
            m.insert.return_value.execute.return_value.data = [
                {
                    "id": "event-uuid-1",
                    "client_id": "c-uuid-1",
                    "event_date": "2026-11-28",
                    "title": "Social Campaign Shoot",
                    "event_type": "shoot",
                    "source": "manual",
                }
            ]
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_calendar.get_supabase_admin_client", return_value=mock_db):
        response = client.post(
            "/api/admin/clients/c-uuid-1/calendar-events",
            json={
                "event_date": "2026-11-28",
                "title": "Social Campaign Shoot",
                "event_type": "shoot",
                "description": "Shoot at client office",
                "start_time": "10:00:00",
                "end_time": "13:00:00",
            },
        )
    assert response.status_code == 201
    assert response.json()["id"] == "event-uuid-1"
    assert response.json()["source"] == "manual"


def test_update_calendar_event_success():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "client_calendar_events":
            # existing query
            m.select.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
                {"id": "event-uuid-1", "client_id": "c-uuid-1", "title": "Old Title"}
            ]
            # update query
            m.update.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
                {"id": "event-uuid-1", "client_id": "c-uuid-1", "title": "Updated Title"}
            ]
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_calendar.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            "/api/admin/clients/c-uuid-1/calendar-events/event-uuid-1",
            json={"title": "Updated Title"},
        )
    assert response.status_code == 200
    assert response.json()["title"] == "Updated Title"


def test_delete_calendar_event_success():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "client_calendar_events":
            m.select.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
                {"id": "event-uuid-1"}
            ]
            m.delete.return_value.eq.return_value.eq.return_value.execute.return_value.data = []
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_calendar.get_supabase_admin_client", return_value=mock_db):
        response = client.delete("/api/admin/clients/c-uuid-1/calendar-events/event-uuid-1")
    assert response.status_code == 200
    assert "deleted" in response.json()["message"].lower()


# ============================================================================
# 3. EXCEL IMPORT & MERGE ENDPOINTS
# ============================================================================

def test_preview_calendar_import_endpoint():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "client_calendar_events":
            m.select.return_value.eq.return_value.execute.return_value.data = []
        return m

    mock_db.table.side_effect = mock_table

    excel_bytes = _create_sample_excel([
        {"date": "2026-11-20", "title": "Preview Event"},
    ])

    with patch("app.api.routes.admin_calendar.get_supabase_admin_client", return_value=mock_db):
        response = client.post(
            "/api/admin/clients/c-uuid-1/calendar-events/preview-import",
            files={"file": ("schedule.xlsx", excel_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        )
    assert response.status_code == 200
    data = response.json()
    assert data["valid_rows"] == 1
    assert data["to_insert_count"] == 1
    assert data["invalid_rows"] == 0


def test_execute_calendar_import_merge_endpoint():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "client_calendar_events":
            # existing
            m.select.return_value.eq.return_value.execute.return_value.data = []
            # insert
            m.insert.return_value.execute.return_value.data = [{"id": "new-evt-1"}]
        return m

    mock_db.table.side_effect = mock_table

    excel_bytes = _create_sample_excel([
        {"date": "2026-11-20", "title": "Merge Event"},
    ])

    with patch("app.api.routes.admin_calendar.get_supabase_admin_client", return_value=mock_db):
        response = client.post(
            "/api/admin/clients/c-uuid-1/calendar-events/import",
            files={"file": ("schedule.xlsx", excel_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        )
    assert response.status_code == 200
    data = response.json()
    assert data["inserted"] == 1
    assert data["updated"] == 0
    assert data["skipped"] == 0
