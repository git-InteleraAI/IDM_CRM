import re
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.dependencies.auth import get_current_admin
from app.core.supabase_admin import get_supabase_admin_client


router = APIRouter(
    prefix="/api/admin/clients",
    tags=["Admin - Client Management"],
)


class CreateClientAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=150)
    business_name: str = Field(min_length=2, max_length=200)
    joining_date: date
    location: str = Field(min_length=2, max_length=500)

    monthly_reels_commitment: int = Field(ge=0)
    monthly_posts_commitment: int = Field(ge=0)

    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)

    contact_number: str = Field(min_length=7, max_length=30)
    logo_url: Optional[str] = None


class UpdateClientAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    business_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    location: Optional[str] = Field(default=None, min_length=2, max_length=500)
    contact_number: Optional[str] = Field(default=None, min_length=7, max_length=30)
    monthly_reels_commitment: Optional[int] = Field(default=None, ge=0)
    monthly_posts_commitment: Optional[int] = Field(default=None, ge=0)
    status: Optional[str] = Field(default=None, pattern=r"^(active|inactive)$")
    logo_url: Optional[str] = None


def _extract_storage_path(url: str | None) -> str | None:
    if not url:
        return None
    marker = "/client-logos/"
    idx = url.find(marker)
    if idx == -1:
        return None
    path = url[idx + len(marker):].strip()
    if not path or ".." in path or "\\" in path:
        return None
    return path.split("?")[0].split("#")[0] or None


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
)
def create_client_account(
    payload: CreateClientAccountRequest,
    admin: dict = Depends(get_current_admin),
):
    """
    Create a client company and its linked Supabase login account.
    Only authenticated administrators can create client accounts.
    """

    name = payload.name.strip()
    business_name = payload.business_name.strip()
    location = payload.location.strip()
    email = payload.email.strip().lower()
    contact_number = payload.contact_number.strip()

    if len(name) < 2 or len(name) > 150:
        raise HTTPException(
            status_code=422,
            detail="Client name must be between 2 and 150 characters.",
        )

    if len(business_name) < 2 or len(business_name) > 200:
        raise HTTPException(
            status_code=422,
            detail="Business name must be between 2 and 200 characters.",
        )

    if len(location) < 2 or len(location) > 500:
        raise HTTPException(
            status_code=422,
            detail="Location must be between 2 and 500 characters.",
        )

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 254:
        raise HTTPException(
            status_code=422,
            detail="Please provide a valid email address.",
        )

    if len(contact_number) < 7 or len(contact_number) > 30:
        raise HTTPException(
            status_code=422,
            detail="Contact number must be between 7 and 30 characters.",
        )

    if len(payload.password) < 8 or len(payload.password) > 128:
        raise HTTPException(
            status_code=422,
            detail="Password must be between 8 and 128 characters.",
        )

    db = get_supabase_admin_client()

    client_id = None
    auth_user_id = None

    try:
        # 1. Create the client company.
        client_response = (
            db.table("clients")
            .insert({
                "name": name,
                "business_name": business_name,
                "joining_date": payload.joining_date.isoformat(),
                "location": location,
                "monthly_reels_commitment":
                    payload.monthly_reels_commitment,
                "monthly_posts_commitment":
                    payload.monthly_posts_commitment,
                "contact_number": contact_number,
                "logo_url": payload.logo_url,
            })
            .execute()
        )

        clients = client_response.data or []

        if not clients:
            raise RuntimeError(
                "Client creation returned no database record."
            )

        client = clients[0]
        client_id = client["id"]

        # 2. Create the Supabase Auth account.
        auth_response = db.auth.admin.create_user({
            "email": email,
            "password": payload.password,
            "email_confirm": True,
            "user_metadata": {
                "full_name": name,
            },
        })

        auth_user = auth_response.user

        if auth_user is None:
            raise RuntimeError(
                "Supabase did not return the created user."
            )

        auth_user_id = str(auth_user.id)

        # 3. Link the login account to the client company.
        (
            db.table("profiles")
            .insert({
                "id": auth_user_id,
                "full_name": name,
                "role": "client",
                "client_id": client_id,
            })
            .execute()
        )

        return {
            "message": "Client and login account created successfully.",
            "client": client,
            "login": {
                "user_id": auth_user_id,
                "email": email,
                "role": "client",
            },
        }

    except Exception as exc:

        # Roll back partially created records.
        if auth_user_id:
            try:
                db.auth.admin.delete_user(auth_user_id)
            except Exception:
                pass

        if client_id:
            try:
                (
                    db.table("clients")
                    .delete()
                    .eq("id", client_id)
                    .execute()
                )
            except Exception:
                pass

        if payload.logo_url:
            logo_path = _extract_storage_path(payload.logo_url)
            if logo_path:
                try:
                    db.storage.from_("client-logos").remove([logo_path])
                except Exception:
                    pass

        error_text = str(exc).lower()

        if (
            "already registered" in error_text
            or "already been registered" in error_text
            or "already exists" in error_text
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            ) from exc

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=(
                "Unable to create the client account. "
                "Please check the database before retrying."
            ),
        ) from exc


@router.get("/dashboard/stats")
def get_admin_dashboard_stats(
    admin: dict = Depends(get_current_admin),
):
    """
    Retrieve system-wide operational statistics for the Admin Dashboard.
    """
    db = get_supabase_admin_client()

    try:
        # 1. Total, active, inactive clients
        clients_res = db.table("clients").select("id, status").execute()
        clients = clients_res.data or []
        total_clients = len(clients)
        active_clients = sum(1 for c in clients if c.get("status") == "active")
        inactive_clients = total_clients - active_clients

        # 2. Active campaigns
        campaigns_res = db.table("campaigns").select("id, status").execute()
        campaigns = campaigns_res.data or []
        active_campaigns = sum(1 for c in campaigns if c.get("status") == "active")

        # 3. Total leads
        leads_res = db.table("leads").select("id", count="exact").execute()
        total_leads = (
            leads_res.count if leads_res.count is not None else len(leads_res.data or [])
        )

        # 4. Recent lead activities
        activities_res = (
            db.table("lead_activities")
            .select("id, activity_type, description, created_at, lead_id, created_by")
            .order("created_at", desc=True)
            .limit(10)
            .execute()
        )
        activities = activities_res.data or []

        lead_ids = list({a["lead_id"] for a in activities if a.get("lead_id")})
        lead_map = {}
        if lead_ids:
            leads_info = (
                db.table("leads")
                .select("id, full_name, phone_number")
                .in_("id", lead_ids)
                .execute()
            )
            lead_map = {item["id"]: item for item in (leads_info.data or [])}

        enriched_activities = []
        for a in activities:
            lead_info = lead_map.get(a.get("lead_id"))
            enriched_activities.append({
                "id": a["id"],
                "activity_type": a.get("activity_type"),
                "description": a.get("description"),
                "created_at": a.get("created_at"),
                "lead_name": lead_info.get("full_name") if lead_info else "Lead",
                "lead_phone": lead_info.get("phone_number") if lead_info else "",
            })

        # 5. Upcoming follow-ups
        reminders_res = (
            db.table("reminders")
            .select("id, lead_id, reminder_at, note, status, created_at")
            .eq("status", "pending")
            .order("reminder_at", desc=False)
            .limit(10)
            .execute()
        )
        reminders = reminders_res.data or []
        reminder_lead_ids = list({r["lead_id"] for r in reminders if r.get("lead_id")})
        r_lead_map = {}
        if reminder_lead_ids:
            r_leads = (
                db.table("leads")
                .select("id, full_name, phone_number")
                .in_("id", reminder_lead_ids)
                .execute()
            )
            r_lead_map = {item["id"]: item for item in (r_leads.data or [])}

        enriched_reminders = []
        for r in reminders:
            lead_info = r_lead_map.get(r.get("lead_id"))
            enriched_reminders.append({
                "id": r["id"],
                "lead_id": r.get("lead_id"),
                "reminder_at": r.get("reminder_at"),
                "note": r.get("note"),
                "status": r.get("status"),
                "lead_name": lead_info.get("full_name") if lead_info else "Lead",
                "lead_phone": lead_info.get("phone_number") if lead_info else "",
            })

        return {
            "total_clients": total_clients,
            "active_clients": active_clients,
            "inactive_clients": inactive_clients,
            "active_campaigns": active_campaigns,
            "total_leads": total_leads,
            "recent_activities": enriched_activities,
            "upcoming_follow_ups": enriched_reminders,
        }
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load admin dashboard statistics.",
        ) from exc


@router.get("/{client_id}/overview")
def get_client_workspace_overview(
    client_id: str,
    admin: dict = Depends(get_current_admin),
):
    """
    Retrieve consolidated workspace data for a specific client.
    """
    db = get_supabase_admin_client()

    try:
        # 1. Fetch client
        client_res = db.table("clients").select("*").eq("id", client_id).execute()
        if not client_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Client not found.",
            )
        client_data = client_res.data[0]

        # 2. Campaigns for this client
        campaigns_res = (
            db.table("campaigns")
            .select(
                "id, name, status, sheet_url, spreadsheet_id, worksheet_gid, "
                "sync_interval_minutes, last_synced_at, created_at, updated_at"
            )
            .eq("client_id", client_id)
            .order("created_at", desc=True)
            .execute()
        )
        campaigns = campaigns_res.data or []
        campaign_ids = [c["id"] for c in campaigns]

        # 3. Total leads and pending enquiries for this client
        total_leads = 0
        pending_leads = 0
        if campaign_ids:
            leads_res = (
                db.table("leads")
                .select("id, workflow_status")
                .in_("campaign_id", campaign_ids)
                .execute()
            )
            leads_data = leads_res.data or []
            total_leads = len(leads_data)
            pending_leads = sum(
                1 for l in leads_data if l.get("workflow_status") == "pending"
            )

        # 4. Calendar events for this client
        calendar_res = (
            db.table("client_calendar_events")
            .select(
                "id, event_date, title, event_type, description, start_time, end_time"
            )
            .eq("client_id", client_id)
            .order("event_date", desc=False)
            .execute()
        )
        calendar_events = calendar_res.data or []

        return {
            "client": client_data,
            "campaigns": campaigns,
            "total_campaigns": len(campaigns),
            "active_campaigns": sum(
                1 for c in campaigns if c.get("status") == "active"
            ),
            "total_leads": total_leads,
            "pending_leads": pending_leads,
            "calendar_events": calendar_events,
            "calendar_events_count": len(calendar_events),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load client workspace data.",
        ) from exc


@router.patch("/{client_id}")
def update_client_account(
    client_id: str,
    payload: UpdateClientAccountRequest,
    admin: dict = Depends(get_current_admin),
):
    """
    Update an existing client's details, commitments, status, or branding.
    """
    db = get_supabase_admin_client()

    existing_res = db.table("clients").select("*").eq("id", client_id).execute()
    if not existing_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client not found.",
        )
    existing_client = existing_res.data[0]

    update_data = {}
    if payload.name is not None:
        trimmed = payload.name.strip()
        if len(trimmed) < 2 or len(trimmed) > 150:
            raise HTTPException(
                status_code=422,
                detail="Client name must be between 2 and 150 characters.",
            )
        update_data["name"] = trimmed

    if payload.business_name is not None:
        trimmed = payload.business_name.strip()
        if len(trimmed) < 2 or len(trimmed) > 200:
            raise HTTPException(
                status_code=422,
                detail="Business name must be between 2 and 200 characters.",
            )
        update_data["business_name"] = trimmed

    if payload.location is not None:
        trimmed = payload.location.strip()
        if len(trimmed) < 2 or len(trimmed) > 500:
            raise HTTPException(
                status_code=422,
                detail="Location must be between 2 and 500 characters.",
            )
        update_data["location"] = trimmed

    if payload.contact_number is not None:
        trimmed = payload.contact_number.strip()
        if len(trimmed) < 7 or len(trimmed) > 30:
            raise HTTPException(
                status_code=422,
                detail="Contact number must be between 7 and 30 characters.",
            )
        update_data["contact_number"] = trimmed

    if payload.monthly_reels_commitment is not None:
        if payload.monthly_reels_commitment < 0:
            raise HTTPException(
                status_code=422,
                detail="Monthly reels commitment cannot be negative.",
            )
        update_data["monthly_reels_commitment"] = payload.monthly_reels_commitment

    if payload.monthly_posts_commitment is not None:
        if payload.monthly_posts_commitment < 0:
            raise HTTPException(
                status_code=422,
                detail="Monthly posts commitment cannot be negative.",
            )
        update_data["monthly_posts_commitment"] = payload.monthly_posts_commitment

    if payload.status is not None:
        if payload.status not in ("active", "inactive"):
            raise HTTPException(
                status_code=422,
                detail="Status must be either 'active' or 'inactive'.",
            )
        update_data["status"] = payload.status

    if payload.logo_url is not None:
        update_data["logo_url"] = payload.logo_url

    if not update_data:
        return existing_client

    update_data["updated_at"] = "now()"

    update_res = (
        db.table("clients")
        .update(update_data)
        .eq("id", client_id)
        .execute()
    )

    if not update_res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update client record.",
        )

    # Optional logo cleanup: if new logo replaces previous logo
    old_logo = existing_client.get("logo_url")
    if (
        payload.logo_url
        and old_logo
        and payload.logo_url != old_logo
    ):
        old_path = _extract_storage_path(old_logo)
        if old_path:
            try:
                db.storage.from_("client-logos").remove([old_path])
            except Exception:
                pass

    return update_res.data[0]
