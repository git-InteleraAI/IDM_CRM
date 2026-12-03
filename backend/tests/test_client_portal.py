from datetime import date, datetime, timedelta, timezone
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo
from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.api.dependencies.auth import get_current_user
from app.core.supabase_admin import get_supabase_admin_client

client = TestClient(app)

MOCK_CLIENT_ID = "00000000-0000-0000-0000-000000000001"
MOCK_CAMPAIGN_ID = "11111111-1111-1111-1111-111111111111"
MOCK_LEAD_ID = "22222222-2222-2222-2222-222222222222"
MOCK_USER_ID = "33333333-3333-3333-3333-333333333333"

CLIENT_USER = {
    "id": MOCK_USER_ID,
    "email": "client@example.com",
    "role": "client",
    "client_id": MOCK_CLIENT_ID,
}


@pytest.fixture(autouse=True)
def clean_dependency_overrides():
    yield
    app.dependency_overrides.clear()


def _get_mock_db(
    lead_state: dict,
    campaign_id: str = MOCK_CAMPAIGN_ID,
    client_id: str = MOCK_CLIENT_ID,
    fail_activity_insert: bool = False,
):
    """
    Creates a mock Supabase admin client simulating leads, campaigns, and lead_activities tables.
    """
    mock_db = MagicMock()
    activities_store = []

    # Persistent table mocks so side_effects and state persist
    campaigns_table = MagicMock()
    leads_table = MagicMock()
    activities_table = MagicMock()

    # CAMPAIGNS TABLE
    def campaigns_select(*args, **kwargs):
        sel = MagicMock()
        def eq_first(field1, val1):
            mock1 = MagicMock()
            def eq_second(field2, val2):
                mock2 = MagicMock()
                # If checking id and client_id
                cid = val1 if field1 == "id" else (val2 if field2 == "id" else None)
                cl_id = val1 if field1 == "client_id" else (val2 if field2 == "client_id" else None)
                if cid == campaign_id and cl_id == client_id:
                    mock2.limit.return_value.execute.return_value = MagicMock(data=[{
                        "id": campaign_id,
                        "client_id": client_id,
                        "name": "Summer Promo",
                        "status": "active",
                    }])
                else:
                    mock2.limit.return_value.execute.return_value = MagicMock(data=[])
                return mock2
            mock1.eq = eq_second
            return mock1
        sel.eq = eq_first
        return sel
    campaigns_table.select = campaigns_select

    # LEADS TABLE
    def leads_select(*args, **kwargs):
        sel = MagicMock()
        def eq_chain(field, value):
            eq_mock = MagicMock()
            if field == "id" and value == MOCK_LEAD_ID:
                eq_mock.limit.return_value.execute.return_value = MagicMock(data=[dict(lead_state)])
            else:
                eq_mock.limit.return_value.execute.return_value = MagicMock(data=[])
            return eq_mock
        sel.eq = eq_chain
        return sel
    leads_table.select = leads_select

    def leads_update(updates):
        upd = MagicMock()
        def eq_chain(field, value):
            if field == "id" and value == MOCK_LEAD_ID:
                lead_state.update(updates)
            eq_res = MagicMock()
            eq_res.execute.return_value = MagicMock(data=[dict(lead_state)])
            return eq_res
        upd.eq = eq_chain
        return upd
    leads_table.update = leads_update

    # LEAD_ACTIVITIES TABLE
    def activities_insert(payload):
        if fail_activity_insert:
            raise RuntimeError("Database connection lost during activity insert")
        ins = MagicMock()
        record = dict(payload)
        record["id"] = f"act-{len(activities_store) + 1}"
        record["created_at"] = datetime.now(timezone.utc).isoformat()
        activities_store.append(record)
        ins.execute.return_value = MagicMock(data=[record])
        return ins
    activities_table.insert = activities_insert

    def table_router(name: str):
        if name == "campaigns":
            return campaigns_table
        if name == "leads":
            return leads_table
        if name == "lead_activities":
            return activities_table
        return MagicMock()

    mock_db.table.side_effect = table_router
    return mock_db, activities_store


# ============================================================================
# 1. DATE VALIDATION TESTS
# ============================================================================

def test_update_lead_call_done_date_past_rejected():
    """Call Done Date earlier than current date in IST must be rejected with 422."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    today_ist = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    yesterday_ist = today_ist - timedelta(days=1)

    response = client.patch(
        f"/api/client-portal/leads/{MOCK_LEAD_ID}",
        json={"call_done_date": yesterday_ist.isoformat()},
    )
    assert response.status_code == 422
    errors = response.json()["detail"]
    assert any("Call Done Date cannot be earlier than today" in str(e) for e in errors)


def test_update_lead_call_done_date_today_accepted():
    """Call Done Date matching today in IST must be accepted."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    today_ist = datetime.now(ZoneInfo("Asia/Kolkata")).date()

    lead_state = {
        "id": MOCK_LEAD_ID,
        "campaign_id": MOCK_CAMPAIGN_ID,
        "full_name": "Test Lead",
        "phone_number": "1234567890",
        "email": "test@lead.com",
        "area": "Downtown",
        "created_time": "2026-11-20T10:00:00Z",
        "platform": "facebook",
        "meta_campaign_name": "Summer",
        "ad_name": "Ad 1",
        "source_status": "new",
        "priority": "warm",
        "workflow_status": "pending",
        "call_done_date": None,
        "response": None,
        "comments": None,
        "reviewed_at": None,
        "created_at": "2026-11-20T10:00:00Z",
        "updated_at": "2026-11-20T10:00:00Z",
    }
    mock_db, activities = _get_mock_db(lead_state)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            f"/api/client-portal/leads/{MOCK_LEAD_ID}",
            json={"call_done_date": today_ist.isoformat()},
        )
    assert response.status_code == 200
    assert lead_state["call_done_date"] == today_ist.isoformat()
    assert len(activities) == 1
    assert activities[0]["activity_type"] == "call_logged"


def test_update_lead_call_done_date_future_accepted():
    """Call Done Date in the future must be accepted."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    future_ist = datetime.now(ZoneInfo("Asia/Kolkata")).date() + timedelta(days=14)

    lead_state = {
        "id": MOCK_LEAD_ID,
        "campaign_id": MOCK_CAMPAIGN_ID,
        "full_name": "Future Lead",
        "phone_number": "1234567890",
        "workflow_status": "pending",
        "call_done_date": None,
        "response": None,
        "comments": None,
        "reviewed_at": None,
    }
    mock_db, activities = _get_mock_db(lead_state)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            f"/api/client-portal/leads/{MOCK_LEAD_ID}",
            json={"call_done_date": future_ist.isoformat()},
        )
    assert response.status_code == 200
    assert lead_state["call_done_date"] == future_ist.isoformat()
    assert len(activities) == 1


def test_update_lead_clear_call_done_date():
    """Clearing Call Done Date by passing None must be allowed."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    lead_state = {
        "id": MOCK_LEAD_ID,
        "campaign_id": MOCK_CAMPAIGN_ID,
        "full_name": "Cleared Lead",
        "workflow_status": "followed_up",
        "call_done_date": "2026-11-30",
        "response": "interested",
        "comments": "Called previously",
        "reviewed_at": None,
    }
    mock_db, activities = _get_mock_db(lead_state)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            f"/api/client-portal/leads/{MOCK_LEAD_ID}",
            json={"call_done_date": None},
        )
    assert response.status_code == 200
    assert lead_state["call_done_date"] is None


# ============================================================================
# 2. MULTIPLE ACTIVITY HISTORY RECORDS TESTS
# ============================================================================

def test_multiple_activities_persisted_without_overwrite():
    """
    Multiple sequential updates create distinct historical records in lead_activities.
    Previous activity records are not overwritten.
    """
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    today_ist = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    future_date = today_ist + timedelta(days=2)

    lead_state = {
        "id": MOCK_LEAD_ID,
        "campaign_id": MOCK_CAMPAIGN_ID,
        "full_name": "Multi Activity Lead",
        "workflow_status": "pending",
        "call_done_date": None,
        "response": None,
        "comments": None,
        "reviewed_at": None,
    }
    mock_db, activities = _get_mock_db(lead_state)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        # 1. First follow-up
        res1 = client.patch(
            f"/api/client-portal/leads/{MOCK_LEAD_ID}",
            json={
                "activity_type": "call_follow_up",
                "call_done_date": today_ist.isoformat(),
                "response": "call_back_required",
                "workflow_status": "followed_up",
                "comments": "Client requested call back in the afternoon",
            },
        )
        assert res1.status_code == 200

        # 2. Second follow-up (2 days later / next interaction)
        res2 = client.patch(
            f"/api/client-portal/leads/{MOCK_LEAD_ID}",
            json={
                "activity_type": "call_follow_up",
                "call_done_date": future_date.isoformat(),
                "response": "interested",
                "workflow_status": "completed",
                "comments": "Client confirmed interest and agreed to demo",
            },
        )
        assert res2.status_code == 200

    # Verify both records exist and contain preserved interaction details
    assert len(activities) == 2
    act1 = activities[0]
    act2 = activities[1]

    assert act1["activity_type"] == "call_follow_up"
    assert f"call_done_date: {today_ist.isoformat()}" in act1["description"]
    assert "response: call_back_required" in act1["description"]
    assert "workflow_status: followed_up" in act1["description"]
    assert "comments: Client requested call back in the afternoon" in act1["description"]
    assert act1["created_by"] == MOCK_USER_ID

    assert act2["activity_type"] == "call_follow_up"
    assert f"call_done_date: {future_date.isoformat()}" in act2["description"]
    assert "response: interested" in act2["description"]
    assert "workflow_status: completed" in act2["description"]
    assert "comments: Client confirmed interest and agreed to demo" in act2["description"]

    # Lead table itself holds the latest state
    assert lead_state["call_done_date"] == future_date.isoformat()
    assert lead_state["response"] == "interested"
    assert lead_state["workflow_status"] == "completed"


def test_activity_insert_failure_triggers_compensating_rollback():
    """
    If lead_activities insert fails, lead table changes must be rolled back
    to prior state and a 500 error raised.
    """
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    today_ist = datetime.now(ZoneInfo("Asia/Kolkata")).date()

    lead_state = {
        "id": MOCK_LEAD_ID,
        "campaign_id": MOCK_CAMPAIGN_ID,
        "full_name": "Rollback Lead",
        "workflow_status": "pending",
        "call_done_date": None,
        "response": None,
        "comments": None,
        "reviewed_at": None,
    }
    mock_db, activities = _get_mock_db(lead_state, fail_activity_insert=True)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            f"/api/client-portal/leads/{MOCK_LEAD_ID}",
            json={
                "call_done_date": today_ist.isoformat(),
                "response": "interested",
                "workflow_status": "completed",
            },
        )

    assert response.status_code == 500
    assert "Unable to save lead activity record" in response.json()["detail"]
    # Compensating rollback restored lead_state
    assert lead_state["call_done_date"] is None
    assert lead_state["response"] is None
    assert lead_state["workflow_status"] == "pending"


# ============================================================================
# 3. SECURITY & TENANT ISOLATION TESTS
# ============================================================================

def test_unauthenticated_request_rejected():
    """Request without authentication returns 401."""
    response = client.patch(
        f"/api/client-portal/leads/{MOCK_LEAD_ID}",
        json={"call_done_date": "2026-12-01"},
    )
    assert response.status_code == 401


def test_admin_user_forbidden_from_client_endpoint():
    """Admin-role user cannot call client portal lead update endpoint (requires role=client)."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "admin-id",
        "email": "admin@example.com",
        "role": "admin",
    }
    response = client.patch(
        f"/api/client-portal/leads/{MOCK_LEAD_ID}",
        json={"call_done_date": (datetime.now(ZoneInfo("Asia/Kolkata")).date() + timedelta(days=1)).isoformat()},
    )
    assert response.status_code == 403
    assert "Client portal access is required" in response.json()["detail"]


def test_cross_client_lead_update_returns_404():
    """Accessing a lead belonging to another client returns 404 Not Found."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER

    # Campaign belongs to a different client
    lead_state = {
        "id": MOCK_LEAD_ID,
        "campaign_id": "other-campaign-id",
        "full_name": "Other Client Lead",
        "workflow_status": "pending",
        "call_done_date": None,
        "response": None,
        "comments": None,
        "reviewed_at": None,
    }
    mock_db, _ = _get_mock_db(lead_state, campaign_id="other-campaign-id", client_id="different-client-id")

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            f"/api/client-portal/leads/{MOCK_LEAD_ID}",
            json={"call_done_date": (datetime.now(ZoneInfo("Asia/Kolkata")).date() + timedelta(days=1)).isoformat()},
        )
    assert response.status_code == 404


# ============================================================================
# 4. DASHBOARD REELS & POSTS COMMITMENT TESTS
# ============================================================================

def test_get_client_dashboard_returns_reels_and_posts_commitment():
    """Client dashboard returns monthly_reels_commitment and monthly_posts_commitment accurately."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER

    mock_db = MagicMock()
    mock_db.table("campaigns").select.return_value.eq.return_value.in_.return_value.order.return_value.execute.return_value = MagicMock(data=[])
    mock_db.table("clients").select.return_value.eq.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[{
            "id": MOCK_CLIENT_ID,
            "name": "Test Client",
            "business_name": "Test Client Corp",
            "logo_url": None,
            "joining_date": "2026-01-01",
            "monthly_reels_commitment": 4,
            "monthly_posts_commitment": 8,
        }]
    )
    mock_db.table("client_calendar_events").select.return_value.eq.return_value.execute.return_value = MagicMock(count=0)
    mock_db.table("content_items").select.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[
            {"content_type": "reel", "status": "published", "created_at": datetime.now(timezone.utc).isoformat()},
            {"content_type": "reel", "status": "editing", "created_at": datetime.now(timezone.utc).isoformat()},
            {"content_type": "post", "status": "published", "created_at": datetime.now(timezone.utc).isoformat()},
        ]
    )

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/client-portal/dashboard")

    assert response.status_code == 200
    data = response.json()
    assert data["stats"]["monthly_reels_commitment"] == 4
    assert data["stats"]["monthly_posts_commitment"] == 8
    assert data["stats"]["reels_published_this_month"] == 1
    assert data["stats"]["posts_published_this_month"] == 1


def test_get_client_dashboard_preserves_zero_commitments():
    """Zero commitments in clients table are preserved as 0 and not overwritten."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER

    mock_db = MagicMock()
    mock_db.table("campaigns").select.return_value.eq.return_value.in_.return_value.order.return_value.execute.return_value = MagicMock(data=[])
    mock_db.table("clients").select.return_value.eq.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[{
            "id": MOCK_CLIENT_ID,
            "name": "Zero Client",
            "business_name": "Zero Client Corp",
            "logo_url": None,
            "joining_date": "2026-01-01",
            "monthly_reels_commitment": 0,
            "monthly_posts_commitment": 0,
        }]
    )
    mock_db.table("client_calendar_events").select.return_value.eq.return_value.execute.return_value = MagicMock(count=0)
    mock_db.table("content_items").select.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/client-portal/dashboard")

    assert response.status_code == 200
    data = response.json()
    assert data["stats"]["monthly_reels_commitment"] == 0
    assert data["stats"]["monthly_posts_commitment"] == 0


def _build_campaign_leads_mock_db(leads_rows: list[dict], owner_client_id: str = MOCK_CLIENT_ID):
    """Stateful mock Supabase client supporting eq, or_, order, range, and count='exact'."""
    mock_db = MagicMock()

    def table_side_effect(table_name: str):
        table_mock = MagicMock()
        if table_name == "campaigns":
            def campaigns_select(*args, **kwargs):
                state = {}
                sel = MagicMock()

                def eq_fn(field, val):
                    state[field] = val
                    return sel

                def limit_fn(_n):
                    res = MagicMock()
                    if state.get("id") == MOCK_CAMPAIGN_ID and state.get("client_id") == owner_client_id:
                        res.execute.return_value = MagicMock(
                            data=[{"id": MOCK_CAMPAIGN_ID, "client_id": owner_client_id, "name": "Promo", "status": "active"}]
                        )
                    else:
                        res.execute.return_value = MagicMock(data=[])
                    return res

                sel.eq = eq_fn
                sel.limit = limit_fn
                return sel

            table_mock.select = campaigns_select
            return table_mock

        if table_name == "leads":
            def leads_select(*args, **kwargs):
                eq_filters: dict[str, object] = {}
                or_term: str | None = None
                range_bounds: tuple[int, int] | None = None
                sel = MagicMock()

                def eq_fn(field, val):
                    eq_filters[field] = val
                    return sel

                def or_fn(expr: str):
                    nonlocal or_term
                    # Extract pattern between %...%
                    if "%" in expr:
                        or_term = expr.split("%")[1].lower()
                    return sel

                def order_fn(*_a, **_kw):
                    return sel

                def range_fn(start: int, end: int):
                    nonlocal range_bounds
                    range_bounds = (start, end)
                    return sel

                def execute_fn():
                    filtered = [
                        row for row in leads_rows
                        if all(row.get(k) == v for k, v in eq_filters.items())
                    ]
                    if or_term:
                        filtered = [
                            row for row in filtered
                            if or_term in (row.get("full_name") or "").lower()
                            or or_term in (row.get("phone_number") or "").lower()
                            or or_term in (row.get("email") or "").lower()
                        ]
                    total = len(filtered)
                    if range_bounds is not None:
                        s, e = range_bounds
                        page_rows = filtered[s : e + 1]
                    else:
                        page_rows = filtered
                    return MagicMock(data=page_rows, count=total)

                sel.eq = eq_fn
                sel.or_ = or_fn
                sel.order = order_fn
                sel.range = range_fn
                sel.execute = execute_fn
                return sel

            table_mock.select = leads_select
            return table_mock

        return table_mock

    mock_db.table.side_effect = table_side_effect
    return mock_db


SAMPLE_CAMPAIGN_LEADS = [
    {"id": "l1", "campaign_id": MOCK_CAMPAIGN_ID, "full_name": "Alice Converted", "phone_number": "9001", "email": "alice@ex.com", "workflow_status": "completed", "response": "converted", "created_at": "2026-03-05T10:00:00Z"},
    {"id": "l2", "campaign_id": MOCK_CAMPAIGN_ID, "full_name": "Bob Pending", "phone_number": "9002", "email": "bob@ex.com", "workflow_status": "pending", "response": "interested", "created_at": "2026-03-04T10:00:00Z"},
    {"id": "l3", "campaign_id": MOCK_CAMPAIGN_ID, "full_name": "Charlie Converted", "phone_number": "9003", "email": "charlie@ex.com", "workflow_status": "followed_up", "response": "converted", "created_at": "2026-03-03T10:00:00Z"},
    {"id": "l4", "campaign_id": MOCK_CAMPAIGN_ID, "full_name": "Alice Pending", "phone_number": "9004", "email": "alice2@ex.com", "workflow_status": "pending", "response": "not_contacted", "created_at": "2026-03-02T10:00:00Z"},
    {"id": "l5", "campaign_id": MOCK_CAMPAIGN_ID, "full_name": "Diana Converted", "phone_number": "9005", "email": "diana@ex.com", "workflow_status": "completed", "response": "converted", "created_at": "2026-03-01T10:00:00Z"},
]


def test_list_campaign_leads_response_converted_and_pagination():
    """response=converted filters before pagination and updates exact totals."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    mock_db = _build_campaign_leads_mock_db(SAMPLE_CAMPAIGN_LEADS)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        res_p1 = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?response=converted&page=1&page_size=2")
        res_p2 = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?response=converted&page=2&page_size=2")

    assert res_p1.status_code == 200
    d1 = res_p1.json()
    assert [l["id"] for l in d1["leads"]] == ["l1", "l3"]
    assert d1["pagination"] == {"page": 1, "page_size": 2, "total": 3, "total_pages": 2}

    assert res_p2.status_code == 200
    d2 = res_p2.json()
    assert [l["id"] for l in d2["leads"]] == ["l5"]
    assert d2["pagination"] == {"page": 2, "page_size": 2, "total": 3, "total_pages": 2}


def test_list_campaign_leads_response_converted_with_search():
    """response=converted combines with search before pagination."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    mock_db = _build_campaign_leads_mock_db(SAMPLE_CAMPAIGN_LEADS)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        res = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?response=converted&search=Alice")

    assert res.status_code == 200
    data = res.json()
    assert [l["id"] for l in data["leads"]] == ["l1"]
    assert data["pagination"]["total"] == 1


def test_list_campaign_leads_rejects_invalid_response_and_workflow_converted():
    """Invalid response values and workflow_status=converted are rejected with 422."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER

    res_bad_resp = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?response=bogus")
    res_bad_wf = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?workflow_status=converted")

    assert res_bad_resp.status_code == 422
    assert res_bad_wf.status_code == 422


def test_list_campaign_leads_existing_workflow_and_omitted_response_compatible():
    """Existing workflow_status filter and callers omitting response remain compatible."""
    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    mock_db = _build_campaign_leads_mock_db(SAMPLE_CAMPAIGN_LEADS)

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        res_all = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads")
        res_pending = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?workflow_status=pending")

    assert res_all.status_code == 200
    assert res_all.json()["pagination"]["total"] == 5

    assert res_pending.status_code == 200
    assert [l["id"] for l in res_pending.json()["leads"]] == ["l2", "l4"]


def test_list_campaign_leads_tenant_isolation_and_auth():
    """Unauthenticated and cross-client campaign lead requests are blocked."""
    res_unauth = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?response=converted")
    assert res_unauth.status_code in (401, 403)

    app.dependency_overrides[get_current_user] = lambda: CLIENT_USER
    mock_db = _build_campaign_leads_mock_db(SAMPLE_CAMPAIGN_LEADS, owner_client_id="other-client-id")

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        res_other = client.get(f"/api/client-portal/campaigns/{MOCK_CAMPAIGN_ID}/leads?response=converted")

    assert res_other.status_code == 404


