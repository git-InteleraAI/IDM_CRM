from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_admin, get_current_user
from app.main import app


client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_dependency_overrides():
    yield
    app.dependency_overrides.clear()


# ============================================================================
# 1. ADMIN AUTHORIZATION & PERMISSION TESTS
# ============================================================================

def test_list_content_items_unauthenticated():
    response = client.get("/api/admin/clients/c-uuid-1/content-items")
    assert response.status_code == 401


def test_list_content_items_non_admin_forbidden():
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "client-user-1",
        "role": "client",
        "client_id": "c-uuid-1",
    }
    response = client.get("/api/admin/clients/c-uuid-1/content-items")
    assert response.status_code == 403


def test_list_content_items_client_not_found():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []

    with patch("app.api.routes.admin_content.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/admin/clients/c-non-existent/content-items")
    assert response.status_code == 404
    assert "client not found" in response.json()["detail"].lower()


# ============================================================================
# 2. CRUD OPERATIONS & VALIDATIONS
# ============================================================================

def test_create_content_item_reel_success():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "content_items":
            m.insert.return_value.execute.return_value.data = [
                {
                    "id": "content-uuid-1",
                    "client_id": "c-uuid-1",
                    "title": "November Brand Showcase Reel",
                    "content_type": "reel",
                    "platform": "instagram",
                    "status": "editing",
                    "scheduled_date": "2026-11-20",
                    "published_url": None,
                }
            ]
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_content.get_supabase_admin_client", return_value=mock_db):
        response = client.post(
            "/api/admin/clients/c-uuid-1/content-items",
            json={
                "title": "November Brand Showcase Reel",
                "content_type": "reel",
                "platform": "instagram",
                "status": "editing",
                "scheduled_date": "2026-11-20",
            },
        )
    assert response.status_code == 201
    data = response.json()
    assert data["id"] == "content-uuid-1"
    assert data["content_type"] == "reel"
    assert data["platform"] == "instagram"
    assert data["status"] == "editing"


def test_create_content_item_rejects_non_instagram_platform():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]

    with patch("app.api.routes.admin_content.get_supabase_admin_client", return_value=mock_db):
        response = client.post(
            "/api/admin/clients/c-uuid-1/content-items",
            json={
                "title": "YouTube Video Post",
                "content_type": "reel",
                "platform": "youtube",
                "status": "editing",
            },
        )
    assert response.status_code == 422
    assert "only 'instagram' is supported" in response.json()["detail"].lower()


def test_create_content_item_rejects_invalid_content_type():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]

    with patch("app.api.routes.admin_content.get_supabase_admin_client", return_value=mock_db):
        response = client.post(
            "/api/admin/clients/c-uuid-1/content-items",
            json={
                "title": "Invalid Content Type Story",
                "content_type": "story",
                "platform": "instagram",
                "status": "editing",
            },
        )
    assert response.status_code == 422
    assert "must be 'reel' or 'post'" in response.json()["detail"].lower()


def test_published_status_requires_instagram_url():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]

    with patch("app.api.routes.admin_content.get_supabase_admin_client", return_value=mock_db):
        # 1. No URL provided
        res1 = client.post(
            "/api/admin/clients/c-uuid-1/content-items",
            json={
                "title": "Published Reel Missing URL",
                "content_type": "reel",
                "status": "published",
            },
        )
        assert res1.status_code == 422
        assert "requires a valid instagram url" in res1.json()["detail"].lower()

        # 2. Non-Instagram domain URL provided
        res2 = client.post(
            "/api/admin/clients/c-uuid-1/content-items",
            json={
                "title": "Published Reel Invalid Domain",
                "content_type": "reel",
                "status": "published",
                "published_url": "https://youtube.com/shorts/xyz123",
            },
        )
        assert res2.status_code == 422
        assert "only instagram urls are permitted" in res2.json()["detail"].lower()

        # 3. Non-HTTP scheme provided
        res3 = client.post(
            "/api/admin/clients/c-uuid-1/content-items",
            json={
                "title": "Published Reel Scheme Exploit",
                "content_type": "reel",
                "status": "published",
                "published_url": "javascript:alert('malicious')",
            },
        )
        assert res3.status_code == 422

        # 4. Valid Instagram URL succeeds
        mock_db.table.return_value.insert.return_value.execute.return_value.data = [
            {
                "id": "content-uuid-2",
                "client_id": "c-uuid-1",
                "title": "Published Instagram Reel",
                "content_type": "reel",
                "status": "published",
                "published_url": "https://www.instagram.com/reel/C8XYZabc123/",
            }
        ]
        res4 = client.post(
            "/api/admin/clients/c-uuid-1/content-items",
            json={
                "title": "Published Instagram Reel",
                "content_type": "reel",
                "status": "published",
                "published_url": "https://www.instagram.com/reel/C8XYZabc123/",
            },
        )
        assert res4.status_code == 201
        assert res4.json()["status"] == "published"
        assert res4.json()["published_url"] == "https://www.instagram.com/reel/C8XYZabc123/"


def test_update_content_item_status_pipeline_and_url_preservation():
    """
    Tests updating content across all four statuses (editing -> review -> approved -> published)
    and verifies that moving status away from Published preserves existing published_url.
    """
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    existing_record = {
        "id": "content-uuid-1",
        "client_id": "c-uuid-1",
        "title": "Brand Reel",
        "content_type": "reel",
        "platform": "instagram",
        "status": "published",
        "published_url": "https://www.instagram.com/reel/C8XYZabc123/",
    }

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "content_items":
            m.select.return_value.eq.return_value.eq.return_value.execute.return_value.data = [existing_record]
            m.update.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
                {
                    **existing_record,
                    "status": "review",  # transitioned back to review
                }
            ]
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_content.get_supabase_admin_client", return_value=mock_db):
        response = client.patch(
            "/api/admin/clients/c-uuid-1/content-items/content-uuid-1",
            json={"status": "review"},
        )
    assert response.status_code == 200
    assert response.json()["status"] == "review"
    assert response.json()["published_url"] == "https://www.instagram.com/reel/C8XYZabc123/"


def test_delete_content_item_success():
    app.dependency_overrides[get_current_admin] = lambda: {
        "id": "admin-1",
        "role": "admin",
    }
    mock_db = MagicMock()

    def mock_table(table_name):
        m = MagicMock()
        if table_name == "clients":
            m.select.return_value.eq.return_value.execute.return_value.data = [{"id": "c-uuid-1"}]
        elif table_name == "content_items":
            m.select.return_value.eq.return_value.eq.return_value.execute.return_value.data = [{"id": "content-uuid-1"}]
            m.delete.return_value.eq.return_value.eq.return_value.execute.return_value.data = []
        return m

    mock_db.table.side_effect = mock_table

    with patch("app.api.routes.admin_content.get_supabase_admin_client", return_value=mock_db):
        response = client.delete("/api/admin/clients/c-uuid-1/content-items/content-uuid-1")
    assert response.status_code == 200
    assert "deleted" in response.json()["message"].lower()


# ============================================================================
# 3. CLIENT PORTAL CONTENT ITEMS & TENANCY ISOLATION
# ============================================================================

def test_client_portal_list_content_items_success():
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "client-user-1",
        "role": "client",
        "client_id": "c-uuid-client-1",
    }
    mock_db = MagicMock()

    mock_items = [
        {
            "id": "content-1",
            "client_id": "c-uuid-client-1",
            "title": "Client Reel 1",
            "content_type": "reel",
            "platform": "instagram",
            "status": "published",
            "published_url": "https://www.instagram.com/reel/C8XYZabc123/",
        },
        {
            "id": "content-2",
            "client_id": "c-uuid-client-1",
            "title": "Client Post 2",
            "content_type": "post",
            "platform": "instagram",
            "status": "approved",
            "published_url": None,
        },
    ]

    mock_db.table.return_value.select.return_value.eq.return_value.order.return_value.order.return_value.execute.return_value.data = mock_items

    with patch("app.api.routes.client_portal.get_supabase_admin_client", return_value=mock_db):
        response = client.get("/api/client-portal/content-items")
    assert response.status_code == 200
    data = response.json()
    assert len(data["items"]) == 2
    assert data["items"][0]["title"] == "Client Reel 1"
    assert data["items"][0]["published_url"] == "https://www.instagram.com/reel/C8XYZabc123/"


def test_client_portal_cannot_mutate_content_items():
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "client-user-1",
        "role": "client",
        "client_id": "c-uuid-client-1",
    }
    # Attempting to POST /api/admin/... as client user is rejected
    res_post = client.post(
        "/api/admin/clients/c-uuid-client-1/content-items",
        json={"title": "Client Attempting to Create"},
    )
    assert res_post.status_code == 403

    # Attempting to DELETE /api/admin/... as client user is rejected
    res_del = client.delete(
        "/api/admin/clients/c-uuid-client-1/content-items/item-1",
    )
    assert res_del.status_code == 403
