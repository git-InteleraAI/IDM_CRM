import re
from datetime import date
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.dependencies.auth import get_current_admin
from app.core.supabase_admin import get_supabase_admin_client


router = APIRouter(
    prefix="/api/admin/clients/{client_id}/content-items",
    tags=["Admin - Content Studio"],
)

VALID_CONTENT_TYPES = {"reel", "post"}
VALID_STATUSES = {"editing", "review", "approved", "published"}
VALID_PLATFORMS = {"instagram"}
INSTAGRAM_HOSTS = {"instagram.com", "www.instagram.com", "instagr.am", "www.instagr.am"}


def validate_instagram_url(url: Optional[str], required: bool = False) -> Optional[str]:
    """
    Validates that a URL is a valid HTTP/HTTPS Instagram URL.
    Rejects unrelated domains, non-HTTP schemes, and malformed strings.
    """
    if not url or not url.strip():
        if required:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Published content requires a valid Instagram URL.",
            )
        return None

    cleaned_url = url.strip()
    try:
        parsed = urlparse(cleaned_url)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid URL format.",
        ) from exc

    if parsed.scheme.lower() not in ("http", "https"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Instagram URL must use http:// or https:// protocol.",
        )

    hostname = (parsed.hostname or "").lower()
    if hostname not in INSTAGRAM_HOSTS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"URL domain '{hostname}' is not supported. Only Instagram URLs are permitted.",
        )

    if not parsed.path or parsed.path == "/":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Instagram URL must point to a specific post, reel, or profile resource.",
        )

    return cleaned_url


class CreateContentItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=2, max_length=250)
    description: Optional[str] = Field(default=None, max_length=5000)
    content_type: str = Field(default="reel")
    platform: str = Field(default="instagram")
    status: str = Field(default="editing")
    scheduled_date: Optional[date] = None
    published_url: Optional[str] = None


class UpdateContentItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, min_length=2, max_length=250)
    description: Optional[str] = Field(default=None, max_length=5000)
    content_type: Optional[str] = None
    platform: Optional[str] = None
    status: Optional[str] = None
    scheduled_date: Optional[date] = None
    published_url: Optional[str] = None


def _require_client_exists(db, client_id: str):
    res = db.table("clients").select("id").eq("id", client_id).execute()
    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client not found.",
        )


@router.get("")
def list_client_content_items(
    client_id: str,
    content_type: Optional[str] = Query(default=None),
    content_status: Optional[str] = Query(default=None, alias="status"),
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2040),
    admin: dict = Depends(get_current_admin),
):
    """
    Retrieve all content items (Reels and Posts) for a client, with optional filtering.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    query = db.table("content_items").select("*").eq("client_id", client_id)

    if content_type:
        cleaned_type = content_type.strip().lower()
        if cleaned_type not in VALID_CONTENT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid content type '{content_type}'. Must be 'reel' or 'post'.",
            )
        query = query.eq("content_type", cleaned_type)

    if content_status:
        cleaned_status = content_status.strip().lower()
        if cleaned_status not in VALID_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid status '{content_status}'. Must be one of: {', '.join(sorted(VALID_STATUSES))}.",
            )
        query = query.eq("status", cleaned_status)

    res = query.order("scheduled_date", desc=False).order("created_at", desc=True).execute()
    items = res.data or []

    # Filter by month and year in memory if provided
    if month is not None or year is not None:
        filtered = []
        for item in items:
            dt_str = item.get("scheduled_date") or item.get("created_at")
            if not dt_str:
                continue
            try:
                item_date = date.fromisoformat(dt_str[:10])
                if month is not None and item_date.month != month:
                    continue
                if year is not None and item_date.year != year:
                    continue
                filtered.append(item)
            except Exception:
                continue
        items = filtered

    return {"items": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_content_item(
    client_id: str,
    payload: CreateContentItemRequest,
    admin: dict = Depends(get_current_admin),
):
    """
    Create a new Reel or Post content item for a client.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    content_type = payload.content_type.strip().lower()
    if content_type not in VALID_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid content type '{payload.content_type}'. Must be 'reel' or 'post'.",
        )

    platform = payload.platform.strip().lower()
    if platform not in VALID_PLATFORMS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid platform '{payload.platform}'. Only 'instagram' is supported.",
        )

    content_status = payload.status.strip().lower()
    if content_status not in VALID_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid status '{payload.status}'. Must be one of: {', '.join(sorted(VALID_STATUSES))}.",
        )

    # Validate published URL
    is_published = (content_status == "published")
    validated_url = validate_instagram_url(payload.published_url, required=is_published)

    insert_data = {
        "client_id": client_id,
        "title": payload.title.strip(),
        "description": payload.description.strip() if payload.description else None,
        "content_type": content_type,
        "platform": platform,
        "status": content_status,
        "scheduled_date": payload.scheduled_date.isoformat() if payload.scheduled_date else None,
        "published_url": validated_url,
        "created_by": admin.get("id"),
    }

    insert_res = db.table("content_items").insert(insert_data).execute()
    if not insert_res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create content item.",
        )

    return insert_res.data[0]


@router.patch("/{item_id}")
def update_content_item(
    client_id: str,
    item_id: str,
    payload: UpdateContentItemRequest,
    admin: dict = Depends(get_current_admin),
):
    """
    Update details, status, schedule, or published URL of a content item.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    # Verify item exists and belongs to client
    existing_res = (
        db.table("content_items")
        .select("*")
        .eq("id", item_id)
        .eq("client_id", client_id)
        .execute()
    )
    if not existing_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content item not found.",
        )
    existing_item = existing_res.data[0]

    update_data = {}

    if payload.title is not None:
        trimmed_title = payload.title.strip()
        if len(trimmed_title) < 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Title must be at least 2 characters.",
            )
        update_data["title"] = trimmed_title

    if payload.description is not None:
        update_data["description"] = payload.description.strip() or None

    if payload.content_type is not None:
        cleaned_type = payload.content_type.strip().lower()
        if cleaned_type not in VALID_CONTENT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid content type '{payload.content_type}'. Must be 'reel' or 'post'.",
            )
        update_data["content_type"] = cleaned_type

    if payload.platform is not None:
        cleaned_platform = payload.platform.strip().lower()
        if cleaned_platform not in VALID_PLATFORMS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid platform '{payload.platform}'. Only 'instagram' is supported.",
            )
        update_data["platform"] = cleaned_platform

    # Determine target status
    target_status = existing_item.get("status")
    if payload.status is not None:
        cleaned_status = payload.status.strip().lower()
        if cleaned_status not in VALID_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid status '{payload.status}'. Must be one of: {', '.join(sorted(VALID_STATUSES))}.",
            )
        target_status = cleaned_status
        update_data["status"] = cleaned_status

    if payload.scheduled_date is not None:
        update_data["scheduled_date"] = payload.scheduled_date.isoformat()

    # Published URL logic:
    # 1. If explicit published_url provided in payload
    if payload.published_url is not None:
        if payload.published_url.strip() == "":
            # Explicitly cleared
            if target_status == "published":
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Published content requires a valid Instagram URL.",
                )
            update_data["published_url"] = None
        else:
            validated_url = validate_instagram_url(payload.published_url, required=True)
            update_data["published_url"] = validated_url
    else:
        # If no new URL passed but status is transitioning to published, ensure existing has URL
        if target_status == "published":
            existing_url = existing_item.get("published_url")
            if not existing_url:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Published content requires a valid Instagram URL.",
                )

    if not update_data:
        return existing_item

    update_data["updated_at"] = "now()"

    update_res = (
        db.table("content_items")
        .update(update_data)
        .eq("id", item_id)
        .eq("client_id", client_id)
        .execute()
    )

    if not update_res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update content item.",
        )

    return update_res.data[0]


@router.delete("/{item_id}")
def delete_content_item(
    client_id: str,
    item_id: str,
    admin: dict = Depends(get_current_admin),
):
    """
    Delete a content item permanently.
    """
    db = get_supabase_admin_client()
    _require_client_exists(db, client_id)

    # Verify item exists and belongs to client
    existing_res = (
        db.table("content_items")
        .select("id")
        .eq("id", item_id)
        .eq("client_id", client_id)
        .execute()
    )
    if not existing_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content item not found.",
        )

    db.table("content_items").delete().eq("id", item_id).eq("client_id", client_id).execute()

    return {"message": "Content item deleted successfully."}
