from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.api.dependencies.auth import get_current_admin, get_current_user


client = TestClient(app)

VALID_PAYLOAD = {
    "name": "Wayne Enterprises",
    "business_name": "Wayne Enterprises Inc",
    "joining_date": "2026-05-01",
    "location": "Gotham City",
    "monthly_reels_commitment": 4,
    "monthly_posts_commitment": 8,
    "email": "bruce@wayne.com",
    "password": "SuperSecretPassword123",
    "contact_number": "+15559876543",
    "logo_url": "https://test.supabase.co/storage/v1/object/public/client-logos/uuid-logo.png",
}


@pytest.fixture(autouse=True)
def clean_dependency_overrides():
    """Ensure dependency overrides are cleaned up after each test."""
    yield
    app.dependency_overrides.clear()


# ============================================================================
# 1. AUTHENTICATION & AUTHORIZATION TESTS
# ============================================================================

def test_create_client_unauthenticated():
    """Requests without a token must be rejected with 401."""
    response = client.post("/api/admin/clients", json=VALID_PAYLOAD)
    assert response.status_code == 401
    assert "token is required" in response.json()["detail"].lower()


def test_create_client_non_admin_forbidden():
    """Client-role users attempting admin creation must be rejected with 403."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "user-client-1",
        "email": "client@example.com",
        "role": "client",
        "client_id": "client-uuid-1",
    }

    response = client.post("/api/admin/clients", json=VALID_PAYLOAD)
    assert response.status_code == 403
    assert "admin access is required" in response.json()["detail"].lower()


# ============================================================================
# 2. VALIDATION TESTS
# ============================================================================

@pytest.mark.parametrize(
    "field,value,expected_error",
    [
        ("contact_number", "123", "at least 7 characters"),
        ("name", "A", "at least 2 characters"),
        ("business_name", "B", "at least 2 characters"),
        ("location", "L", "at least 2 characters"),
        ("password", "short", "at least 8 characters"),
        ("email", "invalid-email", "valid email"),
    ],
)
def test_create_client_validation_failures(field, value, expected_error):
    """Mismatched or invalid input fields must return 422 Unprocessable Entity."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }

    invalid_payload = {**VALID_PAYLOAD, field: value}
    response = client.post("/api/admin/clients", json=invalid_payload)
    assert response.status_code == 422


# ============================================================================
# 3. SUCCESSFUL CLIENT CREATION
# ============================================================================

def test_create_client_account_success():
    """Full successful three-stage account creation without password leakage."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }

    mock_db = MagicMock()
    # Mock client insert
    mock_db.table.return_value.insert.return_value.execute.return_value.data = [
        {"id": "new-client-uuid", "name": "Wayne Enterprises"}
    ]
    # Mock auth user creation
    mock_user = MagicMock()
    mock_user.id = "new-auth-user-uuid"
    mock_db.auth.admin.create_user.return_value.user = mock_user

    with patch("app.api.routes.admin_clients.get_supabase_admin_client", return_value=mock_db):
        response = client.post("/api/admin/clients", json=VALID_PAYLOAD)

    assert response.status_code == 201
    data = response.json()
    assert data["client"]["id"] == "new-client-uuid"
    assert data["login"]["user_id"] == "new-auth-user-uuid"
    assert data["login"]["email"] == "bruce@wayne.com"
    # Ensure password is never exposed in the response
    assert "password" not in data["login"]
    assert "SuperSecretPassword123" not in response.text


# ============================================================================
# 4. DUPLICATE EMAIL & ROLLBACK TESTS
# ============================================================================

def test_create_client_duplicate_email_conflict():
    """Existing email in Auth raises 409 Conflict and rolls back client record and logo."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }

    mock_db = MagicMock()
    mock_db.table.return_value.insert.return_value.execute.return_value.data = [
        {"id": "new-client-uuid", "name": "Wayne Enterprises"}
    ]
    # Simulate Supabase Auth email already registered exception
    mock_db.auth.admin.create_user.side_effect = Exception("User already registered")

    with patch("app.api.routes.admin_clients.get_supabase_admin_client", return_value=mock_db):
        response = client.post("/api/admin/clients", json=VALID_PAYLOAD)

    assert response.status_code == 409
    assert "already exists" in response.json()["detail"].lower()

    # Verify client rollback delete was called
    mock_db.table.return_value.delete.return_value.eq.assert_called_with("id", "new-client-uuid")
    # Verify storage logo cleanup was called
    mock_db.storage.from_.return_value.remove.assert_called_with(["uuid-logo.png"])


def test_create_client_profile_failure_rollback():
    """Profile linking failure deletes auth user, client record and uploaded logo."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }

    mock_db = MagicMock()
    mock_db.table.return_value.insert.return_value.execute.return_value.data = [
        {"id": "new-client-uuid", "name": "Wayne Enterprises"}
    ]
    mock_user = MagicMock()
    mock_user.id = "new-auth-user-uuid"
    mock_db.auth.admin.create_user.return_value.user = mock_user

    # Profile insert fails
    call_count = 0
    def mock_table_insert(table_name):
        nonlocal call_count
        call_count += 1
        m = MagicMock()
        if table_name == "profiles":
            m.insert.return_value.execute.side_effect = Exception("Database constraint error")
        else:
            m.insert.return_value.execute.return_value.data = [{"id": "new-client-uuid"}]
        return m

    mock_db.table.side_effect = mock_table_insert

    with patch("app.api.routes.admin_clients.get_supabase_admin_client", return_value=mock_db):
        response = client.post("/api/admin/clients", json=VALID_PAYLOAD)

    assert response.status_code == 500

    # Verify Auth user rollback
    mock_db.auth.admin.delete_user.assert_called_with("new-auth-user-uuid")
    # Verify storage cleanup
    mock_db.storage.from_.return_value.remove.assert_called_with(["uuid-logo.png"])


# ============================================================================
# 5. INACTIVE CLIENT ACCESS RESTRICTION TESTS
# ============================================================================

def test_inactive_client_rejected_with_403():
    """When a client is marked inactive, protected client portal requests must return 403."""
    mock_db = MagicMock()

    # 1. Profile response returns role=client with client_id
    mock_user = MagicMock()
    mock_user.id = "client-user-1"
    mock_user.email = "client@example.com"
    mock_db.auth.get_user.return_value.user = mock_user

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "profiles":
            m.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = [
                {"id": "client-user-1", "role": "client", "client_id": "c-uuid-inactive"}
            ]
        elif table_name == "clients":
            # Client record has status='inactive'
            m.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = [
                {"id": "c-uuid-inactive", "status": "inactive"}
            ]
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.dependencies.auth.get_supabase_admin_client", return_value=mock_db):
        response = client.get(
            "/api/client-portal/dashboard",
            headers={"Authorization": "Bearer mock-inactive-client-token"},
        )

    assert response.status_code == 403
    assert "account is deactivated" in response.json()["detail"].lower()


def test_active_client_access_permitted():
    """Active client passes through get_current_user successfully."""
    mock_db = MagicMock()

    mock_user = MagicMock()
    mock_user.id = "client-user-2"
    mock_user.email = "active@example.com"
    mock_db.auth.get_user.return_value.user = mock_user

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "profiles":
            m.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = [
                {"id": "client-user-2", "role": "client", "client_id": "c-uuid-active"}
            ]
        elif table_name == "clients":
            # Client record has status='active'
            m.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = [
                {
                    "id": "c-uuid-active",
                    "status": "active",
                    "name": "Active Client",
                    "business_name": "Active Business",
                    "logo_url": None,
                    "joining_date": "2026-01-01",
                }
            ]
        elif table_name == "campaigns":
            m.select.return_value.eq.return_value.execute.return_value.data = []
        elif table_name == "leads":
            m.select.return_value.in_.return_value.execute.return_value.data = []
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.dependencies.auth.get_supabase_admin_client", return_value=mock_db), \
         patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.get(
            "/api/client-portal/dashboard",
            headers={"Authorization": "Bearer mock-active-client-token"},
        )

    assert response.status_code == 200
    assert response.json()["client_id"] == "c-uuid-active"


# ============================================================================
# 5. ADMIN CLIENT UPDATE & WORKSPACE OVERVIEW TESTS
# ============================================================================

def test_update_client_unauthenticated():
    """Unauthenticated update requests must be rejected with 401."""
    response = client.patch(
        "/api/admin/clients/test-client-id",
        json={"name": "New Name"},
    )
    assert response.status_code == 401


def test_update_client_client_role_forbidden():
    """Client-role users attempting client update must be rejected with 403."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "client-user-1",
        "email": "client@example.com",
        "role": "client",
        "client_id": "c-uuid-1",
    }
    response = client.patch(
        "/api/admin/clients/test-client-id",
        json={"name": "New Name"},
    )
    assert response.status_code == 403


def test_update_client_not_found():
    """Updating a non-existent client returns 404."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []

    with patch("app.api.routes.admin_clients.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            "/api/admin/clients/non-existent-id",
            json={"name": "Valid Client Name"},
        )
    assert response.status_code == 404
    assert "client not found" in response.json()["detail"].lower()


def test_update_client_validation_error():
    """Invalid update values (e.g. invalid status or short name) return 422."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }
    response = client.patch(
        "/api/admin/clients/test-client-id",
        json={"status": "invalid_status"},
    )
    assert response.status_code == 422


def test_update_client_success():
    """Successful client update updates database record and returns updated client."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }
    mock_db = MagicMock()
    # Mock existing client
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {
            "id": "client-uuid-1",
            "name": "Old Client",
            "business_name": "Old Business",
            "location": "Old Location",
            "contact_number": "+1234567890",
            "monthly_reels_commitment": 2,
            "monthly_posts_commitment": 4,
            "status": "active",
            "logo_url": None,
        }
    ]
    # Mock updated client
    mock_db.table.return_value.update.return_value.eq.return_value.execute.return_value.data = [
        {
            "id": "client-uuid-1",
            "name": "Updated Client",
            "business_name": "Updated Business",
            "location": "New Location",
            "contact_number": "+9876543210",
            "monthly_reels_commitment": 5,
            "monthly_posts_commitment": 10,
            "status": "inactive",
            "logo_url": None,
        }
    ]

    with patch("app.api.routes.admin_clients.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            "/api/admin/clients/client-uuid-1",
            json={
                "name": "Updated Client",
                "business_name": "Updated Business",
                "location": "New Location",
                "contact_number": "+9876543210",
                "monthly_reels_commitment": 5,
                "monthly_posts_commitment": 10,
                "status": "inactive",
            },
        )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Updated Client"
    assert data["business_name"] == "Updated Business"
    assert data["status"] == "inactive"
    assert data["monthly_reels_commitment"] == 5


def test_admin_dashboard_stats_success():
    """Admin dashboard stats returns real aggregates."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.execute.return_value.data = [
                {"id": "c1", "status": "active"},
                {"id": "c2", "status": "inactive"},
            ]
        elif table_name == "campaigns":
            m.select.return_value.execute.return_value.data = [
                {"id": "cmp1", "status": "active"},
                {"id": "cmp2", "status": "paused"},
            ]
        elif table_name == "leads":
            m.select.return_value.execute.return_value.count = 42
            m.select.return_value.in_.return_value.execute.return_value.data = [
                {"id": "lead-1", "full_name": "John Doe", "phone_number": "+1234567890"}
            ]
        elif table_name == "lead_activities":
            m.select.return_value.order.return_value.limit.return_value.execute.return_value.data = [
                {
                    "id": "act-1",
                    "activity_type": "status_changed",
                    "description": "Status changed to interested",
                    "created_at": "2026-11-17T10:00:00Z",
                    "lead_id": "lead-1",
                    "created_by": "user-1",
                }
            ]
        elif table_name == "reminders":
            m.select.return_value.eq.return_value.order.return_value.limit.return_value.execute.return_value.data = [
                {
                    "id": "rem-1",
                    "lead_id": "lead-1",
                    "reminder_at": "2026-11-18T10:00:00Z",
                    "note": "Follow up on pricing",
                    "status": "pending",
                    "created_at": "2026-11-17T09:00:00Z",
                }
            ]
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_clients.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/admin/clients/dashboard/stats")

    assert response.status_code == 200
    data = response.json()
    assert data["total_clients"] == 2
    assert data["active_clients"] == 1
    assert data["inactive_clients"] == 1
    assert data["active_campaigns"] == 1
    assert data["total_leads"] == 42
    assert len(data["recent_activities"]) == 1
    assert data["recent_activities"][0]["lead_name"] == "John Doe"
    assert len(data["upcoming_follow_ups"]) == 1
    assert data["upcoming_follow_ups"][0]["note"] == "Follow up on pricing"


def test_client_workspace_overview_success():
    """Client workspace overview delivers consolidated client data."""
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "email": "admin@intelera.com",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [
                {
                    "id": "c-workspace-1",
                    "name": "OneHome Designs",
                    "business_name": "OneHome Designs Private Limited",
                    "status": "active",
                }
            ]
        elif table_name == "campaigns":
            m.select.return_value.eq.return_value.order.return_value.execute.return_value.data = [
                {
                    "id": "cmp-1",
                    "name": "Summer Promotion",
                    "status": "active",
                    "sheet_url": "https://docs.google.com/spreadsheets/d/abc/edit",
                    "spreadsheet_id": "abc",
                }
            ]
        elif table_name == "leads":
            m.select.return_value.in_.return_value.execute.return_value.data = [
                {"id": "lead-1", "workflow_status": "pending"},
                {"id": "lead-2", "workflow_status": "completed"},
            ]
        elif table_name == "client_calendar_events":
            m.select.return_value.eq.return_value.order.return_value.execute.return_value.data = [
                {
                    "id": "cal-1",
                    "event_date": "2026-11-20",
                    "title": "Ad Shoot",
                    "event_type": "shoot",
                }
            ]
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_clients.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/admin/clients/c-workspace-1/overview")

    assert response.status_code == 200
    data = response.json()
    assert data["client"]["name"] == "OneHome Designs"
    assert data["total_campaigns"] == 1
    assert data["active_campaigns"] == 1
    assert data["total_leads"] == 2
    assert data["pending_leads"] == 1
    assert data["calendar_events_count"] == 1

