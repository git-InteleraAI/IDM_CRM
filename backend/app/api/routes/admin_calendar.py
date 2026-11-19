from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.dependencies.auth import get_current_admin
from app.core.supabase_admin import get_supabase_admin_client
from app.services.calendar_import_service import (
    CalendarImportEngine,
    VALID_EVENT_TYPES,
)


router = APIRouter(
    prefix="/api/admin/clients/{client_id}/calendar-events",
    tags=["Admin - Calendar Management"],
)


class CreateCalendarEventRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_date: date
    title: str = Field(min_length=2, max_length=200)
    event_type: str = Field(default="other")
    description: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None


class UpdateCalendarEventRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_date: Optional[date] = None
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    event_type: Optional[str] = None
    description: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None


class ConfirmedImportItem(BaseModel):
    event_date: date
    title: str = Field(min_length=2, max_length=200)
    event_type: str = Field(default="other")
    description: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    action: str = Field(default="insert")
    included: bool = True
    existing_id: Optional[str] = None
    source_sheet: Optional[str] = None
    source_cell: Optional[str] = None


class ConfirmedImportRequest(BaseModel):
    items: list[ConfirmedImportItem]


def _require_client_exists(db, client_id: str):
    res = db.table("clients").select("id").eq("id", client_id).execute()
    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client not found.",
        )


def _validate_event_type(event_type: Optional[str]) -> str:
    if not event_type:
        return "other"
    cleaned = event_type.strip().lower()
    if cleaned not in VALID_EVENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Invalid event type '{event_type}'. "
                f"Must be one of: {', '.join(sorted(VALID_EVENT_TYPES))}."
            ),
        )
    return cleaned


def _validate_time_order(start_time: Optional[str], end_time: Optional[str]):
    if start_time and end_time:
        if end_time <= start_time:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="End time must be after start time.",
            )


@router.get("")
def list_client_calendar_events(
    client_id: str,
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2040),
    admin: dict = Depends(get_current_admin),
):
    """
    List calendar events for a specific client with optional month/year filter.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    query = (
        db.table("client_calendar_events")
        .select("id,client_id,event_date,title,event_type,description,start_time,end_time,source,created_at,updated_at")
        .eq("client_id", client_id)
        .order("event_date", desc=False)
    )

    if year and month:
        start_date = f"{year:04d}-{month:02d}-01"
        # determine next month start
        if month == 12:
            end_date = f"{year + 1:04d}-01-01"
        else:
            end_date = f"{year:04d}-{month + 1:02d}-01"
        query = query.gte("event_date", start_date).lt("event_date", end_date)
    elif year:
        query = query.gte("event_date", f"{year:04d}-01-01").lt("event_date", f"{year + 1:04d}-01-01")

    res = query.execute()
    return {"events": res.data or []}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_client_calendar_event(
    client_id: str,
    payload: CreateCalendarEventRequest,
    admin: dict = Depends(get_current_admin),
):
    """
    Create a manual calendar event for a client.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    event_type = _validate_event_type(payload.event_type)
    _validate_time_order(payload.start_time, payload.end_time)

    title = payload.title.strip()
    if len(title) < 2 or len(title) > 200:
        raise HTTPException(
            status_code=422,
            detail="Title must be between 2 and 200 characters.",
        )

    res = (
        db.table("client_calendar_events")
        .insert({
            "client_id": client_id,
            "event_date": payload.event_date.isoformat(),
            "title": title,
            "event_type": event_type,
            "description": payload.description.strip() if payload.description else None,
            "start_time": payload.start_time or None,
            "end_time": payload.end_time or None,
            "source": "manual",
            "created_by": admin.get("id"),
        })
        .execute()
    )

    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create calendar event.",
        )

    return res.data[0]


@router.patch("/{event_id}")
def update_client_calendar_event(
    client_id: str,
    event_id: str,
    payload: UpdateCalendarEventRequest,
    admin: dict = Depends(get_current_admin),
):
    """
    Update an existing calendar event.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    # Check event exists and belongs to client
    existing_res = (
        db.table("client_calendar_events")
        .select("*")
        .eq("id", event_id)
        .eq("client_id", client_id)
        .execute()
    )
    if not existing_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Calendar event not found.",
        )
    existing_event = existing_res.data[0]

    update_data = {}
    if payload.event_date is not None:
        update_data["event_date"] = payload.event_date.isoformat()

    if payload.title is not None:
        title = payload.title.strip()
        if len(title) < 2 or len(title) > 200:
            raise HTTPException(
                status_code=422,
                detail="Title must be between 2 and 200 characters.",
            )
        update_data["title"] = title

    if payload.event_type is not None:
        update_data["event_type"] = _validate_event_type(payload.event_type)

    if payload.description is not None:
        update_data["description"] = payload.description.strip() or None

    new_start = payload.start_time if payload.start_time is not None else existing_event.get("start_time")
    new_end = payload.end_time if payload.end_time is not None else existing_event.get("end_time")
    _validate_time_order(new_start, new_end)

    if payload.start_time is not None:
        update_data["start_time"] = payload.start_time or None
    if payload.end_time is not None:
        update_data["end_time"] = payload.end_time or None

    if not update_data:
        return existing_event

    update_data["updated_at"] = "now()"

    res = (
        db.table("client_calendar_events")
        .update(update_data)
        .eq("id", event_id)
        .eq("client_id", client_id)
        .execute()
    )

    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update calendar event.",
        )

    return res.data[0]


@router.delete("/{event_id}")
def delete_client_calendar_event(
    client_id: str,
    event_id: str,
    admin: dict = Depends(get_current_admin),
):
    """
    Delete a calendar event for a client.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    # Check event exists
    existing_res = (
        db.table("client_calendar_events")
        .select("id")
        .eq("id", event_id)
        .eq("client_id", client_id)
        .execute()
    )
    if not existing_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Calendar event not found.",
        )

    db.table("client_calendar_events").delete().eq("id", event_id).eq("client_id", client_id).execute()
    return {"message": "Calendar event deleted successfully."}


@router.post("/preview-import")
async def preview_calendar_import(
    client_id: str,
    file: UploadFile = File(...),
    admin: dict = Depends(get_current_admin),
):
    """
    Intelligently analyzes uploaded .xlsx workbook across layouts and worksheets,
    providing reviewable events with confidence, ambiguity flags, and MERGE actions.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    filename = (file.filename or "").lower()
    if not filename.endswith((".xlsx", ".xlsm")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only Excel spreadsheets (.xlsx) are supported.",
        )

    contents = await file.read()
    if len(contents) > 15 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File size exceeds the 15 MB limit.",
        )

    try:
        analysis = CalendarImportEngine.analyze_workbook(contents)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    # Query existing events for this client to compute merge actions
    existing_res = (
        db.table("client_calendar_events")
        .select("id,client_id,event_date,title,source")
        .eq("client_id", client_id)
        .execute()
    )
    existing_events = existing_res.data or []

    preview = CalendarImportEngine.generate_merge_preview(
        existing_events,
        analysis["detected_events"],
        analysis["errors"],
    )

    return {
        "workbook_name": file.filename or "Calendar.xlsx",
        "sheets_detected": analysis["sheets_detected"],
        "layouts_detected": analysis["layouts_detected"],
        **preview,
    }


@router.post("/import-confirmed")
def import_confirmed_calendar_events(
    client_id: str,
    payload: ConfirmedImportRequest,
    admin: dict = Depends(get_current_admin),
):
    """
    Executes an idempotent MERGE import for admin-reviewed, confirmed calendar events.
    Protects manual events and respects user exclusions and date/title adjustments.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    # Query existing events to enforce manual protection on server-side
    existing_res = (
        db.table("client_calendar_events")
        .select("id,client_id,event_date,title,source")
        .eq("client_id", client_id)
        .execute()
    )
    existing_events = existing_res.data or []
    manual_map = {
        f"{ev.get('event_date')}:{str(ev.get('title', '')).strip().lower()}": ev["id"]
        for ev in existing_events
        if ev.get("source") == "manual"
    }

    inserted_count = 0
    updated_count = 0
    skipped_count = 0

    to_insert_records = []

    for item in payload.items:
        if not item.included:
            skipped_count += 1
            continue

        key = f"{item.event_date.isoformat()}:{item.title.strip().lower()}"
        # Protect manual events: never overwrite
        if key in manual_map and item.action != "update":
            skipped_count += 1
            continue

        event_type = _validate_event_type(item.event_type)
        _validate_time_order(item.start_time, item.end_time)

        if item.action == "update" and item.existing_id:
            update_data = {
                "event_date": item.event_date.isoformat(),
                "title": item.title.strip(),
                "event_type": event_type,
                "description": item.description.strip() if item.description else None,
                "start_time": item.start_time or None,
                "end_time": item.end_time or None,
                "updated_at": "now()",
            }
            update_res = (
                db.table("client_calendar_events")
                .update(update_data)
                .eq("id", item.existing_id)
                .eq("client_id", client_id)
                .neq("source", "manual")  # strictly protect manual
                .execute()
            )
            if update_res.data:
                updated_count += 1
            else:
                skipped_count += 1
        elif item.action == "insert":
            to_insert_records.append({
                "client_id": client_id,
                "event_date": item.event_date.isoformat(),
                "title": item.title.strip(),
                "event_type": event_type,
                "description": item.description.strip() if item.description else None,
                "start_time": item.start_time or None,
                "end_time": item.end_time or None,
                "source": "excel_import",
                "import_key": key,
                "created_by": admin.get("id"),
            })

    if to_insert_records:
        insert_res = db.table("client_calendar_events").insert(to_insert_records).execute()
        inserted_count = len(insert_res.data or [])

    return {
        "message": "Calendar events merged successfully.",
        "inserted": inserted_count,
        "updated": updated_count,
        "skipped": skipped_count,
        "invalid": 0,
        "errors": [],
    }


@router.post("/import")
async def import_calendar_events(
    client_id: str,
    file: UploadFile = File(...),
    admin: dict = Depends(get_current_admin),
):
    """
    Directly parses and executes an idempotent MERGE import for the client calendar.
    Preserves manual events, updates matching previously-imported rows, and inserts new events.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    filename = (file.filename or "").lower()
    if not filename.endswith((".xlsx", ".xlsm")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only Excel spreadsheets (.xlsx) are supported.",
        )

    contents = await file.read()
    try:
        analysis = CalendarImportEngine.analyze_workbook(contents)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    existing_res = (
        db.table("client_calendar_events")
        .select("id,client_id,event_date,title,source")
        .eq("client_id", client_id)
        .execute()
    )
    existing_events = existing_res.data or []

    preview = CalendarImportEngine.generate_merge_preview(
        existing_events,
        analysis["detected_events"],
        analysis["errors"],
    )

    inserted_count = 0
    updated_count = 0

    # 1. Insert new events
    to_insert_records = []
    for item in preview["to_insert"]:
        to_insert_records.append({
            "client_id": client_id,
            "event_date": item["event_date"],
            "title": item["title"],
            "event_type": item["event_type"],
            "description": item["description"],
            "start_time": item["start_time"],
            "end_time": item["end_time"],
            "source": "excel_import",
            "import_key": item["import_key"],
            "created_by": admin.get("id"),
        })

    if to_insert_records:
        insert_res = db.table("client_calendar_events").insert(to_insert_records).execute()
        inserted_count = len(insert_res.data or [])

    # 2. Update existing imported events
    for item in preview["to_update"]:
        update_data = {
            "event_type": item["event_type"],
            "description": item["description"],
            "start_time": item["start_time"],
            "end_time": item["end_time"],
            "updated_at": "now()",
        }
        update_res = (
            db.table("client_calendar_events")
            .update(update_data)
            .eq("id", item["existing_id"])
            .eq("client_id", client_id)
            .execute()
        )
        if update_res.data:
            updated_count += 1

    return {
        "message": "Calendar events imported successfully.",
        "inserted": inserted_count,
        "updated": updated_count,
        "skipped": preview["to_skip_count"],
        "invalid": preview["invalid_count"],
        "errors": preview["errors"],
    }
