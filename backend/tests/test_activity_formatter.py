"""
Tests for activity_formatter service and client portal activity endpoints.
Verifies human-readable formatting, value translations, IST timestamps,
and prevention of raw database keys in client-facing representations.
"""

from datetime import datetime, timezone
from unittest.mock import MagicMock, patch
import pytest

from app.api.dependencies.auth import get_current_user
from app.main import app
from app.services.activity_formatter import (
    build_lead_activity_groups,
    format_ist_datetime,
    format_readable_call_date,
    parse_activity_description,
    parse_activity_record,
    resolve_activity_title,
    sanitize_lead_name,
    sanitize_phone_number,
    translate_value,
)
from fastapi.testclient import TestClient

client = TestClient(app)
CLIENT_USER = {"id": "user-client-123", "role": "client", "client_id": "client-123"}


# ============================================================================
# 1. UNIT TESTS: ACTIVITY FORMATTER FUNCTIONS
# ============================================================================

def test_resolve_activity_title_maps_types_and_handles_unknown():
    assert resolve_activity_title("call_logged") == "Call date updated"
    assert resolve_activity_title("call_follow_up") == "Call follow-up recorded"
    assert resolve_activity_title("status_change") == "Lead status updated"
    assert resolve_activity_title("client_update") == "Lead information updated"

    # Unknown activity types
    assert resolve_activity_title("lead_sync_event") == "Lead Sync Event"
    assert resolve_activity_title("custom-action") == "Custom Action"

    # Missing / empty
    assert resolve_activity_title(None) == "Activity recorded"
    assert resolve_activity_title("") == "Activity recorded"


def test_translate_value_translates_enums_and_cleans_unknown():
    assert translate_value("no_response") == "No response"
    assert translate_value("not_contacted") == "Not contacted"
    assert translate_value("pending") == "Pending"
    assert translate_value("followed_up") == "Followed up"
    assert translate_value("converted") == "Converted"
    assert translate_value("completed") == "Completed"
    assert translate_value("interested") == "Interested"
    assert translate_value("call_back_required") == "Call back required"
    assert translate_value("not_interested") == "Not interested"
    assert translate_value("invalid_contact") == "Invalid contact"
    assert translate_value("none") == "None"
    assert translate_value("cleared") == "None"

    # Unknown values safely capitalized
    assert translate_value("custom_lead_state") == "Custom lead state"
    assert translate_value(None) == "None"


def test_format_ist_datetime_formats_correctly():
    # UTC 10:55:00 is 16:25 (4:25 PM) in IST
    formatted = format_ist_datetime("2026-11-30T10:55:00Z")
    assert formatted == "30 November 2026, 4:25 PM"

    dt = datetime(2026, 11, 30, 10, 55, tzinfo=timezone.utc)
    assert format_ist_datetime(dt) == "30 November 2026, 4:25 PM"

    # Missing / invalid
    assert format_ist_datetime(None) == "—"
    assert format_ist_datetime("") == "—"


def test_format_readable_call_date():
    assert format_readable_call_date("2026-11-30") == "30 November 2026"
    assert format_readable_call_date("2026-05-04") == "4 May 2026"
    assert format_readable_call_date(None) is None
    assert format_readable_call_date("none") is None
    assert format_readable_call_date("cleared") is None


def test_parse_activity_record_call_logged():
    record = parse_activity_record(
        activity_type="call_logged",
        raw_desc="call_done_date: 2026-11-30",
        created_at="2026-11-30T10:55:00Z",
    )
    assert record["title"] == "Call date updated"
    assert record["created_at_ist"] == "30 November 2026, 4:25 PM"
    assert record["details"]["call_done_date"] == "2026-11-30"
    assert record["details"]["call_done_date_formatted"] == "30 November 2026"
    assert "30 November 2026" in record["summary"]

    # Critical check: no raw database keys in client-facing output
    assert "call_done_date:" not in record["summary"]
    assert "call_logged" not in record["title"]


def test_parse_activity_record_call_follow_up_with_no_response():
    record = parse_activity_record(
        activity_type="call_follow_up",
        raw_desc="call_done_date: 2026-11-30; response: no_response; workflow_status: pending; comments: The Lead is Not Responding",
        created_at="2026-11-30T10:55:00Z",
    )
    assert record["title"] == "Call follow-up recorded"
    assert record["details"]["response"] == "No response"
    assert record["details"]["workflow_status"] == "Pending"
    assert record["details"]["call_done_date_formatted"] == "30 November 2026"
    assert record["details"]["comments"] == "The Lead is Not Responding"

    # Summary check
    assert "Response: No response" in record["summary"]
    assert "Status: Pending" in record["summary"]
    assert "Notes recorded" in record["summary"]

    # Critical check: no raw keys in client-facing output
    assert "response:" not in record["summary"]
    assert "workflow_status:" not in record["summary"]
    assert "no_response" not in record["summary"]


def test_parse_activity_record_status_change():
    record = parse_activity_record(
        activity_type="status_change",
        raw_desc="workflow_status: completed",
        created_at="2026-11-30T10:55:00Z",
    )
    assert record["title"] == "Lead status updated"
    assert record["details"]["workflow_status"] == "Completed"
    assert record["summary"] == "Lead status updated to Completed"
    assert "workflow_status:" not in record["summary"]


def test_parse_activity_record_historical_unstructured_text():
    record = parse_activity_record(
        activity_type="client_update",
        raw_desc="Updated lead workflow_status: completed",
        created_at="2026-11-30T10:55:00Z",
    )
    assert record["title"] == "Lead information updated"
    assert record["details"]["workflow_status"] == "Completed"
    assert "workflow_status:" not in record["summary"]


def test_parse_activity_record_missing_and_unknown_types():
    record = parse_activity_record(
        activity_type="webhook_trigger",
        raw_desc="",
        created_at=None,
    )
    assert record["title"] == "Webhook Trigger"
    assert record["summary"] == "Activity recorded"
    assert record["created_at_ist"] == "—"


# ============================================================================
# 2. INTEGRATION TESTS: CLIENT PORTAL ACTIVITIES ENDPOINT
# ============================================================================

def test_list_client_activities_returns_enriched_human_readable_fields():
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER

    mock_db = MagicMock()
    # Campaigns for client
    mock_db.table("campaigns").select.return_value.eq.return_value.in_.return_value.order.return_value.execute.return_value = MagicMock(
        data=[{"id": "camp-1", "name": "Campaign 1"}]
    )
    # Leads for campaigns
    mock_db.table("leads").select.return_value.in_.return_value.execute.return_value = MagicMock(
        data=[{"id": "lead-1", "full_name": "Rohan Mehra", "campaign_id": "camp-1"}]
    )
    # Activities for leads
    mock_db.table("lead_activities").select.return_value.in_.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[
            {
                "id": "act-1",
                "lead_id": "lead-1",
                "activity_type": "call_follow_up",
                "description": "call_done_date: 2026-11-30; response: no_response; workflow_status: pending; comments: Not answering",
                "created_by": "user-client-123",
                "created_at": "2026-11-30T10:55:00Z",
            }
        ]
    )

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/client-portal/activities?limit=50")

    assert response.status_code == 200
    data = response.json()
    assert len(data["activities"]) == 1
    act = data["activities"][0]

    # Verify standard + enriched fields
    assert act["id"] == "act-1"
    assert act["lead_name"] == "Rohan Mehra"
    assert act["activity_type"] == "call_follow_up"
    assert act["activity_title"] == "Call follow-up recorded"
    assert act["created_at_ist"] == "30 November 2026, 4:25 PM"
    assert "Response: No response" in act["human_summary"]
    assert "response:" not in act["human_summary"]
    assert act["details"]["response"] == "No response"
    assert act["details"]["workflow_status"] == "Pending"
    assert act["details"]["call_done_date_formatted"] == "30 November 2026"
    assert act["details"]["comments"] == "Not answering"

    # Verify lead_groups in response
    assert "lead_groups" in data
    assert len(data["lead_groups"]) == 1
    group = data["lead_groups"][0]
    assert group["lead_id"] == "lead-1"
    assert group["lead_name"] == "Rohan Mehra"
    assert group["follow_up_count"] == 1
    assert len(group["activities"]) == 1
    assert group["activities"][0]["sequence_number"] == 1


def test_build_lead_activity_groups_multiple_follow_ups_and_reminders():
    leads = [
        {
            "id": "lead-101",
            "full_name": "Kavita Rao",
            "phone_number": "+91 9988776655",
            "campaign_id": "camp-1",
            "created_at": "2026-11-15T09:00:00Z",
            "call_done_date": "2026-11-20",
            "workflow_status": "followed_up",
            "response": "interested",
        }
    ]
    activities = [
        {
            "id": "act-1",
            "lead_id": "lead-101",
            "activity_type": "call_logged",
            "description": "call_done_date: 2026-11-16",
            "created_at": "2026-11-16T10:00:00Z",
        },
        {
            "id": "act-2",
            "lead_id": "lead-101",
            "activity_type": "call_follow_up",
            "description": "call_done_date: 2026-11-20; response: interested; comments: Agreed to demo",
            "created_at": "2026-11-20T11:00:00Z",
        },
    ]
    reminders = [
        {
            "id": "rem-1",
            "lead_id": "lead-101",
            "reminder_at": "2026-11-22T10:00:00Z",
            "note": "Conduct product demo",
            "status": "completed",
            "created_at": "2026-11-20T11:05:00Z",
            "updated_at": "2026-11-22T10:30:00Z",
        },
        {
            "id": "rem-2",
            "lead_id": "lead-101",
            "reminder_at": "2026-11-25T14:00:00Z",
            "note": "Send commercial proposal",
            "status": "pending",
            "created_at": "2026-11-22T10:35:00Z",
            "updated_at": "2026-11-22T10:35:00Z",
        },
    ]

    groups = build_lead_activity_groups(leads, activities, reminders)

    assert len(groups) == 1
    g = groups[0]
    assert g["lead_id"] == "lead-101"
    assert g["lead_name"] == "Kavita Rao"
    assert g["phone_number"] == "+91 9988776655"
    assert g["lead_created_at_formatted"] == "15 November 2026"
    assert g["call_done_date_formatted"] == "20 November 2026"
    assert g["workflow_status_label"] == "Followed up"
    assert g["latest_response_label"] == "Interested"
    assert g["follow_up_count"] == 2

    # Follow-ups: ordered newest first, with chronological sequence numbers
    assert len(g["activities"]) == 2
    assert g["activities"][0]["id"] == "act-2"
    assert g["activities"][0]["sequence_number"] == 2
    assert g["activities"][1]["id"] == "act-1"
    assert g["activities"][1]["sequence_number"] == 1

    # Reminders: ordered chronologically
    assert len(g["reminders"]) == 2
    assert g["reminders"][0]["id"] == "rem-1"
    assert g["reminders"][0]["is_completed"] is True
    assert g["reminders"][1]["id"] == "rem-2"
    assert g["reminders"][1]["is_completed"] is False
    assert g["pending_reminders_count"] == 1


def test_build_lead_activity_groups_differentiates_identical_names_by_lead_id():
    leads = [
        {"id": "lead-id-1", "full_name": "Suresh Gupta", "campaign_id": "camp-1"},
        {"id": "lead-id-2", "full_name": "Suresh Gupta", "campaign_id": "camp-1"},
    ]
    activities = [
        {"id": "act-1", "lead_id": "lead-id-1", "activity_type": "call_logged", "created_at": "2026-11-28T10:00:00Z"},
        {"id": "act-2", "lead_id": "lead-id-2", "activity_type": "call_logged", "created_at": "2026-11-29T10:00:00Z"},
    ]

    groups = build_lead_activity_groups(leads, activities, [])

    # Must produce 2 distinct groups based on lead_id
    assert len(groups) == 2
    ids = {g["lead_id"] for g in groups}
    assert ids == {"lead-id-1", "lead-id-2"}


def test_sanitize_lead_name_rejects_literal_field_names_and_fallbacks():
    assert sanitize_lead_name("Priya Verma") == "Priya Verma"
    assert sanitize_lead_name("  Anand Kumar  ") == "Anand Kumar"
    assert sanitize_lead_name("full_name") == "Name unavailable"
    assert sanitize_lead_name("FULL_NAME") == "Name unavailable"
    assert sanitize_lead_name("lead_name") == "Name unavailable"
    assert sanitize_lead_name("name") == "Name unavailable"
    assert sanitize_lead_name("unnamed lead") == "Name unavailable"
    assert sanitize_lead_name("null") == "Name unavailable"
    assert sanitize_lead_name("undefined") == "Name unavailable"
    assert sanitize_lead_name("none") == "Name unavailable"
    assert sanitize_lead_name("") == "Name unavailable"
    assert sanitize_lead_name("   ") == "Name unavailable"
    assert sanitize_lead_name(None) == "Name unavailable"


def test_sanitize_phone_number_rejects_literal_field_names_and_fallbacks():
    assert sanitize_phone_number("+91 9876543210") == "+91 9876543210"
    assert sanitize_phone_number("  9876543210  ") == "9876543210"
    assert sanitize_phone_number("phone_number") is None
    assert sanitize_phone_number("PHONE_NUMBER") is None
    assert sanitize_phone_number("phone") is None
    assert sanitize_phone_number("mobile") is None
    assert sanitize_phone_number("contact") is None
    assert sanitize_phone_number("null") is None
    assert sanitize_phone_number("undefined") is None
    assert sanitize_phone_number("none") is None
    assert sanitize_phone_number("") is None
    assert sanitize_phone_number("   ") is None
    assert sanitize_phone_number(None) is None


def test_build_lead_activity_groups_handles_literal_names_and_overdue_reminders():
    leads = [
        {
            "id": "lead-literal-1",
            "full_name": "full_name",
            "phone_number": "phone_number",
            "campaign_id": "camp-1",
        }
    ]
    activities = [
        {
            "id": "act-1",
            "lead_id": "lead-literal-1",
            "activity_type": "call_logged",
            "created_at": "2026-11-28T10:00:00Z",
        }
    ]
    reminders = [
        {
            "id": "rem-past",
            "lead_id": "lead-literal-1",
            "reminder_at": "2020-01-01T10:00:00Z",  # In the past
            "status": "pending",
            "note": "Follow up on contract",
        },
        {
            "id": "rem-future",
            "lead_id": "lead-literal-1",
            "reminder_at": "2099-01-01T10:00:00Z",  # In the future
            "status": "pending",
            "note": "Annual renewal",
        },
    ]

    groups = build_lead_activity_groups(leads, activities, reminders)
    assert len(groups) == 1
    g = groups[0]

    # Rejection of literal column names
    assert g["lead_name"] == "Name unavailable"
    assert g["phone_number"] is None

    # Overdue vs pending reminder
    rems = g["reminders"]
    assert len(rems) == 2
    past_rem = next(r for r in rems if r["id"] == "rem-past")
    assert past_rem["is_overdue"] is True
    assert past_rem["status"] == "overdue"
    assert past_rem["status_label"] == "Overdue"

    future_rem = next(r for r in rems if r["id"] == "rem-future")
    assert future_rem["is_overdue"] is False
    assert future_rem["status"] == "pending"
    assert future_rem["status_label"] == "Pending"


