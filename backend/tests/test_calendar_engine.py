import io
from datetime import date
from unittest.mock import MagicMock, patch

import openpyxl
import pytest
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_admin, get_current_user
from app.main import app
from app.services.calendar_import_service import CalendarImportEngine


client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_dependency_overrides():
    yield
    app.dependency_overrides.clear()


# ============================================================================
# 1. MULTI-LAYOUT PARSING ENGINE UNIT TESTS
# ============================================================================

def test_monthly_grid_layout_parsing():
    """
    Tests parsing of a classic 7-day calendar box grid with weekday headers,
    day numbers, and multi-line activity descriptions.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "November 2026"

    # Row 1: Weekday headers
    ws.append(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])

    # Row 2: Day numbers
    ws.append([1, 2, 3, 4, 5, 6, 7])

    # Row 3: Activities for those days
    ws.append([
        "Commercial Shoot",
        "",
        "Reel Editing",
        "",
        "Campaign Launch",
        "",
        "Sunday Holiday",
    ])

    buf = io.BytesIO()
    wb.save(buf)

    analysis = CalendarImportEngine.analyze_workbook(buf.getvalue())
    assert "November 2026" in analysis["sheets_detected"]
    assert analysis["layouts_detected"]["November 2026"] == "Monthly Calendar Grid"

    events = analysis["detected_events"]
    assert len(events) >= 3

    titles = {ev["title"] for ev in events}
    assert "Commercial Shoot" in titles
    assert "Reel Editing" in titles
    assert "Campaign Launch" in titles

    # Verify event types mapped correctly
    shoot_ev = next(ev for ev in events if ev["title"] == "Commercial Shoot")
    assert shoot_ev["event_type"] == "shoot"
    assert shoot_ev["event_date"] == "2026-11-01"

    edit_ev = next(ev for ev in events if ev["title"] == "Reel Editing")
    assert edit_ev["event_type"] == "editing"
    assert edit_ev["event_date"] == "2026-11-03"


def test_horizontal_matrix_layout_parsing():
    """
    Tests parsing of a horizontal calendar matrix:
    Dates across row 1, channel/category headers in column A.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Matrix Schedule"

    # Row 1: Channel / Dates
    ws.append(["Channel", "2026-11-10", "2026-11-11", "2026-11-12"])

    # Row 2: Instagram Reel activities
    ws.append(["Instagram Reel", "Hook Video Shoot", "", "Product Showcase Edit"])

    # Row 3: Facebook Ads activities
    ws.append(["Facebook Ads", "", "Ad Campaign Live", ""])

    buf = io.BytesIO()
    wb.save(buf)

    analysis = CalendarImportEngine.analyze_workbook(buf.getvalue())
    assert analysis["layouts_detected"]["Matrix Schedule"] == "Horizontal Calendar Matrix"

    events = analysis["detected_events"]
    assert len(events) == 3

    titles = {ev["title"] for ev in events}
    assert "Hook Video Shoot" in titles
    assert "Product Showcase Edit" in titles
    assert "Ad Campaign Live" in titles


def test_vertical_matrix_layout_parsing():
    """
    Tests parsing of a vertical calendar matrix:
    Dates down Column A, channels/categories across row 1.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Vertical Schedule"

    # Row 1: Header row with categories
    ws.append(["Date", "Reels Production", "Paid Ads", "Holidays"])

    # Row 2-4: Dates and activities
    ws.append(["2026-11-15", "Studio Shoot Session", "", ""])
    ws.append(["2026-11-16", "", "Meta Ads Scaling Launch", ""])
    ws.append(["2026-11-17", "", "", "Diwali Holiday"])

    buf = io.BytesIO()
    wb.save(buf)

    analysis = CalendarImportEngine.analyze_workbook(buf.getvalue())
    assert analysis["layouts_detected"]["Vertical Schedule"] == "Vertical Calendar Matrix"

    events = analysis["detected_events"]
    assert len(events) == 3

    dates_map = {ev["event_date"]: ev for ev in events}
    assert "2026-11-15" in dates_map
    assert dates_map["2026-11-15"]["title"] == "Studio Shoot Session"
    assert dates_map["2026-11-15"]["event_type"] == "shoot"

    assert "2026-11-17" in dates_map
    assert dates_map["2026-11-17"]["event_type"] == "holiday"


def test_merged_cell_handling():
    """
    Tests that merged cells in openpyxl are resolved properly so activity titles
    and headers in merged regions are not lost or evaluated as None.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Merged Events"

    ws.append(["Date", "Activity", "Description"])
    ws.append(["2026-11-20", "Brand Commercial Shoot", "Location: Downtown"])
    ws.append(["2026-11-21", "Brand Commercial Shoot", "Location: Downtown"])

    # Merge activity and description cells across rows 2 and 3
    ws.merge_cells("B2:B3")
    ws.merge_cells("C2:C3")

    buf = io.BytesIO()
    wb.save(buf)

    analysis = CalendarImportEngine.analyze_workbook(buf.getvalue())
    events = analysis["detected_events"]

    # Both dates should resolve the merged activity title
    assert len(events) == 2
    assert events[0]["title"] == "Brand Commercial Shoot"
    assert events[1]["title"] == "Brand Commercial Shoot"


def test_date_ambiguity_detection():
    """
    Tests that ambiguous dates (e.g. 03/04/2026 where both month and day <= 12)
    are flagged with is_ambiguous: True and provide candidate ambiguity options.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Ambiguous Dates"

    ws.append(["Date", "Activity"])
    ws.append(["03/04/2026", "Ambiguous Date Campaign"])  # could be 3rd April or 4th March

    buf = io.BytesIO()
    wb.save(buf)

    analysis = CalendarImportEngine.analyze_workbook(buf.getvalue())
    events = analysis["detected_events"]
    assert len(events) == 1

    ev = events[0]
    assert ev["is_ambiguous"] is True
    assert len(ev["ambiguity_options"]) == 2
    assert "2026-04-03" in ev["ambiguity_options"]
    assert "2026-03-04" in ev["ambiguity_options"]


def test_multi_sheet_workbook_analysis():
    """
    Tests that workbooks with multiple sheets containing different layouts
    are aggregated accurately into one analysis result.
    """
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "Sheet1 - Grid"
    ws1.append(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])
    ws1.append([1, 2, 3, 4, 5, 6, 7])
    ws1.append(["Sheet 1 Shoot", "", "", "", "", "", ""])

    ws2 = wb.create_sheet(title="Sheet2 - Table")
    ws2.append(["Date", "Activity", "Category"])
    ws2.append(["2026-11-25", "Sheet 2 Video Editing", "editing"])

    buf = io.BytesIO()
    wb.save(buf)

    analysis = CalendarImportEngine.analyze_workbook(buf.getvalue())
    assert len(analysis["sheets_detected"]) == 2
    assert len(analysis["detected_events"]) == 2

    sheets = {ev["source_sheet"] for ev in analysis["detected_events"]}
    assert "Sheet1 - Grid" in sheets
    assert "Sheet2 - Table" in sheets


# ============================================================================
# 2. CONFIRMED IMPORT ENDPOINT INTEGRATION TESTS
# ============================================================================

def test_confirmed_import_endpoint_success_and_protection():
    """
    Tests POST /api/admin/clients/{client_id}/calendar-events/import-confirmed:
    - Protects manual events from overwrite.
    - Excludes unselected items (included: False).
    - Inserts new items.
    - Updates matching existing imported items.
    """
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
            # 1. Existing events check
            m.select.return_value.eq.return_value.execute.return_value.data = [
                {
                    "id": "manual-evt-1",
                    "client_id": "c-uuid-1",
                    "event_date": "2026-11-20",
                    "title": "Protected Manual Shoot",
                    "source": "manual",
                },
                {
                    "id": "imported-evt-2",
                    "client_id": "c-uuid-1",
                    "event_date": "2026-11-21",
                    "title": "Imported Event V1",
                    "source": "excel_import",
                },
            ]
            # 2. Update execution
            m.update.return_value.eq.return_value.eq.return_value.neq.return_value.execute.return_value.data = [
                {"id": "imported-evt-2"}
            ]
            # 3. Insert execution
            m.insert.return_value.execute.return_value.data = [
                {"id": "new-evt-3"}
            ]
        return m

    mock_db.table.side_effect = mock_table

    payload = {
        "items": [
            # 1. Attempt to overwrite manual event (must be protected/skipped)
            {
                "event_date": "2026-11-20",
                "title": "Protected Manual Shoot",
                "event_type": "shoot",
                "action": "insert",
                "included": True,
            },
            # 2. Update existing imported event
            {
                "event_date": "2026-11-21",
                "title": "Imported Event V1",
                "event_type": "editing",
                "action": "update",
                "existing_id": "imported-evt-2",
                "included": True,
            },
            # 3. Insert new event
            {
                "event_date": "2026-11-22",
                "title": "New Calendar Shoot",
                "event_type": "shoot",
                "action": "insert",
                "included": True,
            },
            # 4. User excluded event (must be skipped)
            {
                "event_date": "2026-11-23",
                "title": "Excluded Event",
                "event_type": "other",
                "action": "insert",
                "included": False,
            },
        ]
    }

    with patch("app.api.routes.admin_calendar.get_supabase_admin_client", return_value=mock_db):
        response = client.post(
            "/api/admin/clients/c-uuid-1/calendar-events/import-confirmed",
            json=payload,
        )

    assert response.status_code == 200
    data = response.json()
    assert data["inserted"] == 1
    assert data["updated"] == 1
    assert data["skipped"] == 2  # 1 manual protected + 1 excluded by user


def test_confirmed_import_endpoint_unauthorized():
    """Verifies that non-admin users cannot call the confirmed import endpoint."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "client-user-1",
        "role": "client",
        "client_id": "c-uuid-1",
    }
    response = client.post(
        "/api/admin/clients/c-uuid-1/calendar-events/import-confirmed",
        json={"items": []},
    )
    assert response.status_code == 403


# ============================================================================
# 3. REGRESSION TEST: EXACT SUPPLIED WORKBOOK PARSING & MERGE
# ============================================================================

def test_supplied_test_workbook_exact_extraction():
    """
    Regression test using the exact supplied workbook:
    IntelEra_Calendar_Import_Test_November_2026.xlsx
    Verifies multi-block horizontal matrix extraction, noise filtering,
    date cell rejection, client description exclusion, and merge protection.
    """
    import os
    fixture_path = os.path.join(os.path.dirname(__file__), "fixtures", "IntelEra_Calendar_Import_Test_November_2026.xlsx")
    assert os.path.exists(fixture_path), f"Fixture not found at {fixture_path}"

    with open(fixture_path, "rb") as f:
        file_bytes = f.read()

    analysis = CalendarImportEngine.analyze_workbook(file_bytes)
    assert analysis["layouts_detected"]["Sheet1"] == "Horizontal Calendar Matrix"

    events = analysis["detected_events"]
    # Total valid activities detected across all 3 blocks
    assert len(events) == 12

    events_by_date = {ev["event_date"]: ev for ev in events}

    # Block 2 assertions
    assert "2026-11-17" in events_by_date
    assert "Creative reel, Daily" in events_by_date["2026-11-17"]["title"]

    assert "2026-11-18" in events_by_date
    assert events_by_date["2026-11-18"]["title"] == "Daily 2 posts"

    assert "2026-11-19" in events_by_date
    assert events_by_date["2026-11-19"]["title"] == "Daily 1 posts"

    assert "2026-11-20" in events_by_date
    assert "Praneeth sir webiste" in events_by_date["2026-11-20"]["title"]

    # Block 3 assertions
    assert "2026-11-21" in events_by_date
    assert events_by_date["2026-11-21"]["title"] == "Daily 2 posts"

    assert "2026-11-23" in events_by_date
    assert "Praneeth sir webiste and app promo video" in events_by_date["2026-11-23"]["title"]

    assert "2026-11-24" in events_by_date
    assert events_by_date["2026-11-24"]["title"] == "Daily 2 posts"

    assert "2026-11-25" in events_by_date
    assert "Creative reel, Daily 1 post" in events_by_date["2026-11-25"]["title"]

    assert "2026-11-26" in events_by_date
    assert "Praneeth sir video Static Dynamic English" in events_by_date["2026-11-26"]["title"]

    assert "2026-11-27" in events_by_date
    assert "Creative reel, Daily 1 post" in events_by_date["2026-11-27"]["title"]

    assert "2026-11-28" in events_by_date
    assert events_by_date["2026-11-28"]["title"] == "Daily 2 posts"

    assert "2026-11-30" in events_by_date
    assert "Praneeth sir webiste and app-2 promo video" in events_by_date["2026-11-30"]["title"]

    # Sunday markers must NOT create events
    assert "2026-11-01" not in events_by_date  # Block 1 Sunday
    assert "2026-11-08" not in events_by_date  # Block 1 Sunday
    assert "2026-11-22" not in events_by_date  # Block 3 Sunday
    assert "2026-11-29" not in events_by_date  # Block 3 Sunday

    # November 1, 2026 must NOT receive November 11 as its activity title
    assert "2026-11-01" not in events_by_date

    # No event title is a date value
    import re
    for ev in events:
        title = ev["title"]
        assert not re.search(r"2026-\d{2}-\d{2}", title), f"Date found in title: {title}"
        assert "00:00:00" not in title, f"Time found in title: {title}"

    # No description contains the client label Manu Express
    for ev in events:
        desc = ev.get("description")
        if desc:
            assert "Manu Express" not in desc

    # Verify Merge Preview on fresh database
    preview_fresh = CalendarImportEngine.generate_merge_preview([], events, [])
    assert preview_fresh["to_insert_count"] == 12
    assert preview_fresh["to_update_count"] == 0
    assert preview_fresh["to_skip_count"] == 0

    # Verify Merge Preview when events already exist as imported (idempotent repeated import)
    existing_imported = [
        {
            "id": f"imported-{idx}",
            "event_date": ev["event_date"],
            "title": ev["title"],
            "source": "excel_import",
        }
        for idx, ev in enumerate(events)
    ]
    preview_repeated = CalendarImportEngine.generate_merge_preview(existing_imported, events, [])
    assert preview_repeated["to_insert_count"] == 0
    assert preview_repeated["to_update_count"] == 12
    assert preview_repeated["to_skip_count"] == 0

    # Verify Merge Preview when events already exist as manual (manual protection)
    existing_manual = [
        {
            "id": f"manual-{idx}",
            "event_date": ev["event_date"],
            "title": ev["title"],
            "source": "manual",
        }
        for idx, ev in enumerate(events)
    ]
    preview_protected = CalendarImportEngine.generate_merge_preview(existing_manual, events, [])
    assert preview_protected["to_insert_count"] == 0
    assert preview_protected["to_update_count"] == 0
    assert preview_protected["to_skip_count"] == 12

