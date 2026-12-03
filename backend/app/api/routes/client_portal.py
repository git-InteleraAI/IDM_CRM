import logging
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.api.dependencies.auth import get_current_user
from app.core.supabase_admin import get_supabase_admin_client
from app.services.activity_formatter import (
    build_lead_activity_groups,
    parse_activity_record,
    sanitize_lead_name,
)

logger = logging.getLogger("uvicorn.error")


router = APIRouter(
    prefix="/api/client-portal",
    tags=["Client Portal"],
)


RESPONSE_VALUES = {
    "not_contacted",
    "interested",
    "not_interested",
    "call_back_required",
    "no_response",
    "invalid_contact",
    "converted",
}


class LeadUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workflow_status: Literal["pending", "followed_up", "completed"] | None = None
    call_done_date: date | None = None
    response: str | None = Field(default=None, max_length=30)
    comments: str | None = Field(default=None, max_length=5000)
    activity_type: str | None = Field(default=None, max_length=50)

    @field_validator("call_done_date")
    @classmethod
    def validate_call_done_date(cls, v: date | None) -> date | None:
        if v is None:
            return v
        try:
            from zoneinfo import ZoneInfo
            today_ist = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        except Exception:
            today_ist = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()

        if v < today_ist:
            raise ValueError(
                f"Call Done Date cannot be earlier than today ({today_ist.isoformat()})."
            )
        return v


class ReminderCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reminder_at: datetime
    note: str | None = Field(default=None, max_length=1000)


class ReminderUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["pending", "completed", "cancelled"]


def _require_client(user: dict) -> str:
    if user.get("role") != "client" or not user.get("client_id"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Client portal access is required.",
        )
    return user["client_id"]


def _get_client_campaign(db, client_id: str, campaign_id: str):
    result = (
        db.table("campaigns")
        .select("id,client_id,name,status,created_at,last_synced_at")
        .eq("id", campaign_id)
        .eq("client_id", client_id)
        .limit(1)
        .execute()
    )

    campaigns = result.data or []
    if not campaigns:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campaign was not found.",
        )

    return campaigns[0]


def _get_client_lead(db, client_id: str, lead_id: str):
    result = (
        db.table("leads")
        .select(
            "id,campaign_id,full_name,phone_number,email,area,"
            "created_time,platform,meta_campaign_name,ad_name,"
            "source_status,priority,workflow_status,call_done_date,"
            "response,comments,reviewed_at,created_at,updated_at"
        )
        .eq("id", lead_id)
        .limit(1)
        .execute()
    )

    leads = result.data or []
    if not leads:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lead was not found.",
        )

    lead = leads[0]
    _get_client_campaign(db, client_id, lead["campaign_id"])
    return lead


def _client_campaigns(db, client_id: str):
    result = (
        db.table("campaigns")
        .select("id,name,status,created_at,last_synced_at")
        .eq("client_id", client_id)
        .in_("status", ["active", "completed"])
        .order("created_at", desc=True)
        .execute()
    )
    return result.data or []


@router.get("/dashboard")
def get_client_dashboard(
    current_user: dict = Depends(get_current_user),
):
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        campaigns = _client_campaigns(db, client_id)
        campaign_ids = [item["id"] for item in campaigns]

        stats = {
            "total_campaigns": len(campaigns),
            "active_campaigns": sum(
                1 for item in campaigns if item["status"] == "active"
            ),
            "completed_campaigns": sum(
                1 for item in campaigns if item["status"] == "completed"
            ),
            "total_leads": 0,
            "total_pending": 0,
            "total_followed_up": 0,
            "total_completed": 0,
            "new_leads": 0,
        }

        if campaign_ids:
            result = (
                db.table("leads")
                .select("id,workflow_status,reviewed_at")
                .in_("campaign_id", campaign_ids)
                .execute()
            )
            leads = result.data or []

            stats["total_leads"] = len(leads)
            stats["total_pending"] = sum(
                1 for lead in leads
                if lead.get("workflow_status") == "pending"
            )
            stats["total_followed_up"] = sum(
                1 for lead in leads
                if lead.get("workflow_status") == "followed_up"
            )
            stats["total_completed"] = sum(
                1 for lead in leads
                if lead.get("workflow_status") == "completed"
            )
            stats["new_leads"] = sum(
                1 for lead in leads if lead.get("reviewed_at") is None
            )

        client_response = (
            db.table("clients")
            .select(
                "id,name,business_name,logo_url,joining_date,"
                "monthly_reels_commitment,monthly_posts_commitment"
            )
            .eq("id", client_id)
            .limit(1)
            .execute()
        )
        client_data = (client_response.data or [{}])[0]
        business_name = (
            client_data.get("business_name")
            or client_data.get("name")
            or "Client Portal"
        )
        logo_url = client_data.get("logo_url")
        joining_date = client_data.get("joining_date")
        raw_reels = client_data.get("monthly_reels_commitment")
        reels_commitment = int(raw_reels) if raw_reels is not None else 0
        raw_posts = client_data.get("monthly_posts_commitment")
        posts_commitment = int(raw_posts) if raw_posts is not None else 0

        # Query calendar events count
        calendar_events_count = 0
        try:
            cal_res = (
                db.table("client_calendar_events")
                .select("id", count="exact")
                .eq("client_id", client_id)
                .execute()
            )
            calendar_events_count = cal_res.count or 0
        except Exception:
            pass

        # Query pending reminders count
        reminders_count = 0
        if campaign_ids:
            try:
                leads_for_rem = (
                    db.table("leads")
                    .select("id")
                    .in_("campaign_id", campaign_ids)
                    .execute()
                )
                lead_ids_for_rem = [l["id"] for l in (leads_for_rem.data or [])]
                if lead_ids_for_rem:
                    rem_res = (
                        db.table("reminders")
                        .select("id", count="exact")
                        .eq("status", "pending")
                        .in_("lead_id", lead_ids_for_rem[:500])
                        .execute()
                    )
                    reminders_count = rem_res.count or 0
            except Exception:
                pass

        stats["monthly_reels_commitment"] = reels_commitment
        stats["monthly_posts_commitment"] = posts_commitment
        stats["calendar_events"] = calendar_events_count
        stats["pending_reminders"] = reminders_count

        # Query content items metrics (Reels & Posts this month)
        reels_published_this_month = 0
        posts_published_this_month = 0
        reels_total_this_month = 0
        posts_total_this_month = 0
        try:
            try:
                from zoneinfo import ZoneInfo
                today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
            except Exception:
                today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
            current_month = today.month
            current_year = today.year
            content_res = (
                db.table("content_items")
                .select("content_type,status,scheduled_date,created_at")
                .eq("client_id", client_id)
                .execute()
            )
            for item in (content_res.data or []):
                dt_str = item.get("scheduled_date") or item.get("created_at")
                if not dt_str:
                    continue
                try:
                    item_dt = date.fromisoformat(dt_str[:10])
                    if item_dt.month == current_month and item_dt.year == current_year:
                        c_type = item.get("content_type")
                        c_status = item.get("status")
                        if c_type == "reel":
                            reels_total_this_month += 1
                            if c_status == "published":
                                reels_published_this_month += 1
                        elif c_type == "post":
                            posts_total_this_month += 1
                            if c_status == "published":
                                posts_published_this_month += 1
                except Exception:
                    continue
        except Exception:
            pass

        stats["reels_published_this_month"] = reels_published_this_month
        stats["posts_published_this_month"] = posts_published_this_month
        stats["reels_total_this_month"] = reels_total_this_month
        stats["posts_total_this_month"] = posts_total_this_month

        return {
            "client_id": client_id,
            "client_name": business_name,
            "business_name": business_name,
            "logo_url": logo_url,
            "joining_date": joining_date,
            "stats": stats,
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to load the client dashboard.",
        )


@router.get("/campaigns")
def list_client_campaigns(
    current_user: dict = Depends(get_current_user),
):
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        campaigns = _client_campaigns(db, client_id)
        campaign_ids = [item["id"] for item in campaigns]

        counts = {}
        if campaign_ids:
            result = (
                db.table("leads")
                .select("campaign_id,workflow_status,reviewed_at")
                .in_("campaign_id", campaign_ids)
                .execute()
            )

            for lead in result.data or []:
                campaign_id = lead["campaign_id"]
                item = counts.setdefault(
                    campaign_id,
                    {
                        "total_leads": 0,
                        "new_leads": 0,
                        "pending": 0,
                        "followed_up": 0,
                        "completed": 0,
                    },
                )
                item["total_leads"] += 1

                if lead.get("reviewed_at") is None:
                    item["new_leads"] += 1

                workflow = lead.get("workflow_status", "pending")
                if workflow in item:
                    item[workflow] += 1

        for campaign in campaigns:
            campaign["lead_stats"] = counts.get(
                campaign["id"],
                {
                    "total_leads": 0,
                    "new_leads": 0,
                    "pending": 0,
                    "followed_up": 0,
                    "completed": 0,
                },
            )

        return {"campaigns": campaigns}

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve campaigns.",
        )


@router.get("/campaigns/{campaign_id}/leads")
def list_campaign_leads(
    campaign_id: str,
    search: str | None = Query(default=None, max_length=100),
    workflow_status: Literal["pending", "followed_up", "completed"] | None = None,
    response: Literal[
        "not_contacted",
        "interested",
        "not_interested",
        "call_back_required",
        "no_response",
        "invalid_contact",
        "converted",
    ] | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        campaign = _get_client_campaign(db, client_id, campaign_id)

        query = (
            db.table("leads")
            .select(
                "id,campaign_id,full_name,phone_number,email,area,"
                "created_time,workflow_status,call_done_date,response,"
                "comments,reviewed_at,created_at,updated_at",
                count="exact",
            )
            .eq("campaign_id", campaign_id)
        )

        if workflow_status:
            query = query.eq("workflow_status", workflow_status)

        if response:
            query = query.eq("response", response)

        if search and search.strip():
            term = (
                search.strip()[:100]
                .replace("%", "")
                .replace("_", "")
                .replace(",", " ")
                .replace("(", " ")
                .replace(")", " ")
            )
            if term:
                pattern = f"%{term}%"
                query = query.or_(
                    f"full_name.ilike.{pattern},"
                    f"phone_number.ilike.{pattern},"
                    f"email.ilike.{pattern}"
                )

        start = (page - 1) * page_size
        result = (
            query.order("created_at", desc=True)
            .range(start, start + page_size - 1)
            .execute()
        )

        return {
            "campaign": campaign,
            "leads": result.data or [],
            "pagination": {
                "page": page,
                "page_size": page_size,
                "total": result.count or 0,
                "total_pages": (
                    (result.count + page_size - 1) // page_size
                    if result.count else 0
                ),
            },
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve campaign leads.",
        )


@router.get("/leads/{lead_id}")
def get_client_lead(
    lead_id: str,
    current_user: dict = Depends(get_current_user),
):
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        lead = _get_client_lead(db, client_id, lead_id)

        activities_result = (
            db.table("lead_activities")
            .select("id,activity_type,description,created_by,created_at")
            .eq("lead_id", lead_id)
            .order("created_at", desc=True)
            .limit(50)
            .execute()
        )

        reminders_result = (
            db.table("reminders")
            .select(
                "id,assigned_user,reminder_at,note,status,created_at,updated_at"
            )
            .eq("lead_id", lead_id)
            .order("reminder_at", desc=False)
            .execute()
        )

        raw_activities = activities_result.data or []
        for act in raw_activities:
            parsed = parse_activity_record(
                act.get("activity_type"),
                act.get("description"),
                act.get("created_at"),
            )
            act["activity_title"] = parsed["title"]
            act["human_summary"] = parsed["summary"]
            act["details"] = parsed["details"]
            act["created_at_ist"] = parsed["created_at_ist"]

        return {
            "lead": lead,
            "activities": raw_activities,
            "reminders": reminders_result.data or [],
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve lead details.",
        )


@router.patch("/leads/{lead_id}")
def update_client_lead(
    lead_id: str,
    payload: LeadUpdate,
    current_user: dict = Depends(get_current_user),
):
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        lead = _get_client_lead(db, client_id, lead_id)
        changes = payload.model_dump(mode="json", exclude_unset=True)

        custom_activity_type = changes.pop("activity_type", None)

        if not changes and not custom_activity_type:
            raise HTTPException(
                status_code=400,
                detail="No lead changes were provided.",
            )

        if "response" in changes:
            response_value = changes["response"]
            if response_value is not None and response_value not in RESPONSE_VALUES:
                raise HTTPException(
                    status_code=422,
                    detail="Invalid lead response value.",
                )

        changes["reviewed_at"] = datetime.now(timezone.utc).isoformat()

        # 1. Update lead record in database
        (
            db.table("leads")
            .update(changes)
            .eq("id", lead_id)
            .execute()
        )

        # 2. Determine activity type
        if custom_activity_type:
            activity_type = custom_activity_type
        elif "call_done_date" in changes and changes["call_done_date"]:
            activity_type = "call_logged"
        elif "workflow_status" in changes:
            activity_type = "status_change"
        else:
            activity_type = "client_update"

        # 3. Construct description preserving interaction details at submission time
        if custom_activity_type == "call_follow_up":
            activity_parts = []
            call_date = changes.get("call_done_date", lead.get("call_done_date"))
            activity_parts.append(f"call_done_date: {call_date if call_date else 'none'}")

            resp = changes.get("response", lead.get("response"))
            activity_parts.append(f"response: {resp if resp else 'not_contacted'}")

            wf = changes.get("workflow_status", lead.get("workflow_status"))
            activity_parts.append(f"workflow_status: {wf if wf else 'pending'}")

            cmts = changes.get("comments", lead.get("comments"))
            if cmts:
                activity_parts.append(f"comments: {cmts}")
        else:
            activity_parts = [
                f"{key}: {value if value is not None else 'cleared'}"
                for key, value in changes.items()
                if key != "reviewed_at"
            ]

        # 4. Insert activity record with atomic compensation
        if activity_parts:
            try:
                act_res = (
                    db.table("lead_activities")
                    .insert({
                        "lead_id": lead_id,
                        "activity_type": activity_type,
                        "description": "; ".join(activity_parts),
                        "created_by": current_user["id"],
                    })
                    .execute()
                )
                if not act_res.data:
                    raise RuntimeError("Lead activity insert returned empty result.")
            except Exception as act_err:
                logger.error(
                    "Failed to persist lead activity for lead %s: %s",
                    lead_id,
                    act_err,
                )
                # Compensating rollback: restore lead to prior state so partial update is not committed
                (
                    db.table("leads")
                    .update({
                        "workflow_status": lead.get("workflow_status"),
                        "call_done_date": lead.get("call_done_date"),
                        "response": lead.get("response"),
                        "comments": lead.get("comments"),
                        "reviewed_at": lead.get("reviewed_at"),
                    })
                    .eq("id", lead_id)
                    .execute()
                )
                raise HTTPException(
                    status_code=500,
                    detail="Unable to save lead activity record.",
                )

        updated_lead = _get_client_lead(db, client_id, lead_id)
        return {"message": "Lead updated successfully.", "lead": updated_lead}

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to update this lead.",
        )


@router.post("/leads/{lead_id}/reminders", status_code=201)
def create_lead_reminder(
    lead_id: str,
    payload: ReminderCreate,
    current_user: dict = Depends(get_current_user),
):
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        _get_client_lead(db, client_id, lead_id)

        reminder_time = payload.reminder_at
        if reminder_time.tzinfo is None:
            raise HTTPException(
                status_code=422,
                detail="Reminder time must include a timezone.",
            )

        result = (
            db.table("reminders")
            .insert({
                "lead_id": lead_id,
                "assigned_user": current_user["id"],
                "reminder_at": reminder_time.isoformat(),
                "note": payload.note,
                "status": "pending",
            })
            .execute()
        )

        return {
            "message": "Reminder created successfully.",
            "reminder": (result.data or [None])[0],
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to create this reminder.",
        )


@router.patch("/reminders/{reminder_id}")
def update_reminder_status(
    reminder_id: str,
    payload: ReminderUpdate,
    current_user: dict = Depends(get_current_user),
):
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        reminder_res = (
            db.table("reminders")
            .select("id,lead_id,status")
            .eq("id", reminder_id)
            .limit(1)
            .execute()
        )
        reminders = reminder_res.data or []
        if not reminders:
            raise HTTPException(
                status_code=404,
                detail="Reminder was not found.",
            )

        # Enforce client ownership through the parent lead and campaign
        _get_client_lead(db, client_id, reminders[0]["lead_id"])

        (
            db.table("reminders")
            .update({
                "status": payload.status,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            })
            .eq("id", reminder_id)
            .execute()
        )

        return {
            "message": "Reminder updated successfully.",
            "status": payload.status,
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to update this reminder.",
        )


@router.get("/activities")
def list_client_activities(
    limit: int = Query(default=50, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    """
    Retrieve chronological activity records across all leads belonging to the authenticated client.
    """
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        campaigns = _client_campaigns(db, client_id)
        campaign_ids = [item["id"] for item in campaigns]

        if not campaign_ids:
            return {"lead_groups": [], "activities": []}

        leads_res = (
            db.table("leads")
            .select("id,full_name,phone_number,created_at,call_done_date,workflow_status,response,campaign_id")
            .in_("campaign_id", campaign_ids)
            .execute()
        )
        leads = leads_res.data or []
        leads_map = {lead["id"]: lead for lead in leads}
        lead_ids = list(leads_map.keys())

        if not lead_ids:
            return {"lead_groups": [], "activities": []}

        activities_res = (
            db.table("lead_activities")
            .select("id,lead_id,activity_type,description,created_by,created_at")
            .in_("lead_id", lead_ids[:500])
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )

        reminders_res = (
            db.table("reminders")
            .select("id,lead_id,reminder_at,note,status,created_at,updated_at")
            .in_("lead_id", lead_ids[:500])
            .order("reminder_at", desc=False)
            .execute()
        )

        activities = activities_res.data or []
        for act in activities:
            lead = leads_map.get(act.get("lead_id"))
            act["lead_name"] = sanitize_lead_name(lead.get("full_name")) if lead else "Name unavailable"
            parsed = parse_activity_record(
                act.get("activity_type"),
                act.get("description"),
                act.get("created_at"),
            )
            act["activity_title"] = parsed["title"]
            act["human_summary"] = parsed["summary"]
            act["details"] = parsed["details"]
            act["created_at_ist"] = parsed["created_at_ist"]

        reminders = reminders_res.data or []

        lead_groups = build_lead_activity_groups(
            leads=leads,
            activities=activities,
            reminders=reminders,
        )

        return {
            "lead_groups": lead_groups,
            "activities": activities,
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve client activities.",
        )


@router.get("/calendar-events")
def list_client_calendar_events(
    current_user: dict = Depends(get_current_user),
):
    """
    Retrieve calendar events for the authenticated client company.
    """
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        res = (
            db.table("client_calendar_events")
            .select("id,client_id,event_date,title,event_type,description,start_time,end_time,created_at")
            .eq("client_id", client_id)
            .order("event_date", desc=False)
            .execute()
        )
        return {"events": res.data or []}

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve calendar events.",
        )


@router.get("/content-items")
def list_client_portal_content_items(
    content_type: str | None = Query(default=None),
    content_status: str | None = Query(default=None, alias="status"),
    current_user: dict = Depends(get_current_user),
):
    """
    Retrieve content items (Reels and Posts) strictly for the authenticated client.
    Enforces server-side authentication and client tenancy isolation.
    """
    client_id = _require_client(current_user)
    db = get_supabase_admin_client()

    try:
        query = (
            db.table("content_items")
            .select("id,client_id,title,description,content_type,platform,status,scheduled_date,published_url,created_at,updated_at")
            .eq("client_id", client_id)
        )

        if content_type:
            cleaned_type = content_type.strip().lower()
            if cleaned_type in ("reel", "post"):
                query = query.eq("content_type", cleaned_type)

        if content_status:
            cleaned_status = content_status.strip().lower()
            if cleaned_status in ("editing", "review", "approved", "published"):
                query = query.eq("status", cleaned_status)

        res = query.order("scheduled_date", desc=False).order("created_at", desc=True).execute()
        return {"items": res.data or []}

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve content items.",
        )


