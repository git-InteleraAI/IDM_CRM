"""
Activity formatting service for Client Portal.
Translates technical database fields, raw activity types, and timestamps into
human-readable, client-facing representations.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timezone, timedelta
from typing import Any

try:
    from zoneinfo import ZoneInfo
    IST_TZ = ZoneInfo("Asia/Kolkata")
except Exception:
    IST_TZ = timezone(timedelta(hours=5, minutes=30))


ACTIVITY_TYPE_TITLES: dict[str, str] = {
    "call_logged": "Call date updated",
    "call_follow_up": "Call follow-up recorded",
    "status_change": "Lead status updated",
    "client_update": "Lead information updated",
}

VALUE_TRANSLATIONS: dict[str, str] = {
    "no_response": "No response",
    "not_contacted": "Not contacted",
    "pending": "Pending",
    "followed_up": "Followed up",
    "converted": "Converted",
    "completed": "Completed",
    "interested": "Interested",
    "call_back_required": "Call back required",
    "not_interested": "Not interested",
    "invalid_contact": "Invalid contact",
    "none": "None",
    "cleared": "None",
}


def resolve_activity_title(activity_type: str | None) -> str:
    """
    Returns a human-readable title for an activity type.
    Maps known technical types or safely capitalizes unknown types.
    """
    if not activity_type or not activity_type.strip():
        return "Activity recorded"

    clean_type = activity_type.strip().lower()
    if clean_type in ACTIVITY_TYPE_TITLES:
        return ACTIVITY_TYPE_TITLES[clean_type]

    # Safe fallback: replace underscores/dashes with spaces and title-case
    words = clean_type.replace("_", " ").replace("-", " ").split()
    return " ".join(word.capitalize() for word in words) if words else "Activity recorded"


def translate_value(val: str | None) -> str:
    """
    Translates raw database enum/state values to human-readable strings.
    """
    if val is None:
        return "None"

    clean_val = str(val).strip().lower()
    if clean_val in VALUE_TRANSLATIONS:
        return VALUE_TRANSLATIONS[clean_val]

    # Format unknown values safely (e.g. "custom_lead_state" -> "Custom lead state")
    words = clean_val.replace("_", " ").replace("-", " ").split()
    if not words:
        return "None"
    return " ".join(words).capitalize()


def sanitize_lead_name(name: Any) -> str:
    """
    Sanitizes lead name. Rejects None, empty, whitespace, or literal field names like
    'full_name', 'lead_name', 'name', 'null', 'undefined'.
    Returns the real name or 'Name unavailable'.
    """
    if name is None:
        return "Name unavailable"
    clean = str(name).strip()
    if not clean or clean.lower() in (
        "full_name",
        "lead_name",
        "name",
        "unnamed lead",
        "null",
        "undefined",
        "none",
    ):
        return "Name unavailable"
    return clean


def sanitize_phone_number(phone: Any) -> str | None:
    """
    Sanitizes phone number. Rejects None, empty, whitespace, or literal field names like
    'phone_number', 'phone', 'mobile', 'null', 'undefined'.
    Returns the real phone or None.
    """
    if phone is None:
        return None
    clean = str(phone).strip()
    if not clean or clean.lower() in (
        "phone_number",
        "phone",
        "mobile",
        "contact",
        "null",
        "undefined",
        "none",
    ):
        return None
    return clean


def format_ist_datetime(dt_or_str: datetime | str | None) -> str:
    """
    Formats a datetime or ISO timestamp string into Indian Standard Time (Asia/Kolkata).
    Format: "30 November 2026, 4:25 PM"
    """
    if not dt_or_str:
        return "—"

    try:
        if isinstance(dt_or_str, datetime):
            dt = dt_or_str
        else:
            # Parse ISO string
            iso_clean = str(dt_or_str).replace("Z", "+00:00")
            dt = datetime.fromisoformat(iso_clean)

        # Convert to IST
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc).astimezone(IST_TZ)
        else:
            dt = dt.astimezone(IST_TZ)

        day = dt.day
        month_year = dt.strftime("%B %Y")
        hour_min_period = dt.strftime("%I:%M %p").lstrip("0")
        return f"{day} {month_year}, {hour_min_period}"
    except Exception:
        return str(dt_or_str)


def format_readable_call_date(date_or_str: date | str | None) -> str | None:
    """
    Formats a date object or 'YYYY-MM-DD' string into readable '30 November 2026'.
    """
    if not date_or_str:
        return None

    try:
        if isinstance(date_or_str, (date, datetime)):
            d = date_or_str
        else:
            clean_str = str(date_or_str).strip()
            if not clean_str or clean_str.lower() in ("none", "cleared"):
                return None
            d = datetime.strptime(clean_str, "%Y-%m-%d").date()

        return f"{d.day} {d.strftime('%B %Y')}"
    except Exception:
        return str(date_or_str)


def parse_activity_description(raw_desc: str | None) -> dict[str, Any]:
    """
    Parses a raw activity description string into structured key-value pairs.
    Handles semicolon-separated key-value pairs, legacy free-text, and JSON-like strings.
    """
    result: dict[str, Any] = {
        "call_done_date": None,
        "call_done_date_formatted": None,
        "response": None,
        "workflow_status": None,
        "comments": None,
        "other_fields": {},
        "raw_text": raw_desc or "",
    }

    if not raw_desc or not raw_desc.strip():
        return result

    desc = raw_desc.strip()

    # Match key-value segments like "key: value" separated by semicolons or newlines
    # Use regex to find "field_name: field_value"
    pattern = re.compile(r"(?:^|;\s*|\n)([a-zA-Z0-9_]+)\s*:\s*([^;]+)")
    matches = pattern.findall(desc)

    matched_keys = set()
    for key, val in matches:
        k = key.strip().lower()
        v = val.strip()
        matched_keys.add(k)

        if k == "call_done_date":
            if v.lower() not in ("none", "cleared"):
                result["call_done_date"] = v
                result["call_done_date_formatted"] = format_readable_call_date(v)
        elif k == "response":
            result["response"] = translate_value(v)
        elif k == "workflow_status":
            result["workflow_status"] = translate_value(v)
        elif k in ("comments", "comment", "notes", "note"):
            result["comments"] = v
        else:
            # Other fields
            clean_label = k.replace("_", " ").capitalize()
            clean_val = translate_value(v) if v.lower() in VALUE_TRANSLATIONS else v
            result["other_fields"][clean_label] = clean_val

    # If no key-value pairs were found, treat as unstructured text
    if not matches:
        # Check for workflow_status in text
        if re.search(r"workflow_status\s*:\s*completed", desc, re.I):
            result["workflow_status"] = "Completed"
        elif re.search(r"workflow_status\s*:\s*followed_up", desc, re.I):
            result["workflow_status"] = "Followed up"
        elif re.search(r"workflow_status\s*:\s*pending", desc, re.I):
            result["workflow_status"] = "Pending"

        # Check for response in text
        if re.search(r"response\s*:\s*no_response", desc, re.I):
            result["response"] = "No response"
        elif re.search(r"response\s*:\s*converted", desc, re.I):
            result["response"] = "Converted"
        elif re.search(r"response\s*:\s*not_contacted", desc, re.I):
            result["response"] = "Not contacted"

        # Check for call_done_date in text
        date_match = re.search(r"call_done_date\s*(?:to|:)?\s*(\d{4}-\d{2}-\d{2})", desc, re.I)
        if date_match:
            result["call_done_date"] = date_match.group(1)
            result["call_done_date_formatted"] = format_readable_call_date(date_match.group(1))

    return result


def build_activity_summary(
    activity_type: str | None,
    parsed: dict[str, Any],
) -> str:
    """
    Constructs a human-readable, client-facing summary without exposing raw database keys.
    """
    clean_type = (activity_type or "").strip().lower()

    # 1. Call follow-up
    if clean_type == "call_follow_up":
        parts = []
        if parsed.get("response"):
            parts.append(f"Response: {parsed['response']}")
        if parsed.get("workflow_status"):
            parts.append(f"Status: {parsed['workflow_status']}")
        if parsed.get("call_done_date_formatted"):
            parts.append(f"Call date: {parsed['call_done_date_formatted']}")

        summary = ". ".join(parts) if parts else "Call follow-up details updated"
        if parsed.get("comments"):
            summary += ". Notes recorded."
        return summary

    # 2. Call logged
    if clean_type == "call_logged":
        if parsed.get("call_done_date_formatted"):
            return f"Call date scheduled for {parsed['call_done_date_formatted']}"
        return "Call date updated"

    # 3. Status change
    if clean_type == "status_change":
        if parsed.get("workflow_status"):
            return f"Lead status updated to {parsed['workflow_status']}"
        return "Lead status updated"

    # 4. Client update
    if clean_type == "client_update":
        if parsed.get("comments"):
            return "Lead notes and information updated"
        if parsed.get("other_fields"):
            fields_str = ", ".join(parsed["other_fields"].keys())
            return f"Lead details updated: {fields_str}"
        return "Lead information updated"

    # Fallback based on parsed fields if available
    if parsed.get("workflow_status"):
        return f"Lead status set to {parsed['workflow_status']}"
    if parsed.get("response"):
        return f"Response recorded: {parsed['response']}"
    if parsed.get("call_done_date_formatted"):
        return f"Call date set to {parsed['call_done_date_formatted']}"

    # General fallback: sanitize raw text if present
    raw = parsed.get("raw_text", "")
    if raw:
        sanitized = re.sub(r"(?:call_done_date|workflow_status|response|comments|lead_id|id)\s*:", "", raw, flags=re.I)
        sanitized = re.sub(r"[{}[\]_\"]", " ", sanitized)
        sanitized = re.sub(r"\s+", " ", sanitized).strip()
        if sanitized:
            return sanitized

    return "Activity recorded"


def parse_activity_record(
    activity_type: str | None,
    raw_desc: str | None,
    created_at: str | datetime | None,
) -> dict[str, Any]:
    """
    Enriches an activity database record into a clean, human-readable dictionary for clients.
    """
    title = resolve_activity_title(activity_type)
    parsed = parse_activity_description(raw_desc)
    summary = build_activity_summary(activity_type, parsed)
    created_at_ist = format_ist_datetime(created_at)

    details = {
        "call_done_date": parsed.get("call_done_date"),
        "call_done_date_formatted": parsed.get("call_done_date_formatted"),
        "response": parsed.get("response"),
        "workflow_status": parsed.get("workflow_status"),
        "comments": parsed.get("comments"),
        "other_fields": parsed.get("other_fields"),
    }

    return {
        "title": title,
        "summary": summary,
        "details": details,
        "created_at_ist": created_at_ist,
    }


def build_lead_activity_groups(
    leads: list[dict[str, Any]],
    activities: list[dict[str, Any]],
    reminders: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Groups activities and reminders by unique lead_id.
    Derives lead-level metrics:
      - lead_name
      - lead_created_at & lead_created_at_formatted
      - call_done_date & call_done_date_formatted
      - workflow_status & workflow_status_label
      - latest_response & latest_response_label
      - follow_up_count
      - latest_activity_date & latest_activity_date_ist
      - activities (sorted newest first, with 1-based chronological sequence numbers)
      - reminders (sorted by reminder_at ascending, with formatted IST timestamps)
    """
    lead_activities_raw: dict[str, list[dict[str, Any]]] = {}
    for act in activities:
        lid = act.get("lead_id")
        if lid:
            lead_activities_raw.setdefault(lid, []).append(act)

    lead_reminders_raw: dict[str, list[dict[str, Any]]] = {}
    for rem in reminders:
        lid = rem.get("lead_id")
        if lid:
            lead_reminders_raw.setdefault(lid, []).append(rem)

    lead_groups: list[dict[str, Any]] = []

    for lead in leads:
        lead_id = lead["id"]
        raw_acts = lead_activities_raw.get(lead_id, [])
        raw_rems = lead_reminders_raw.get(lead_id, [])

        # Sort activities chronologically (oldest first) to assign sequence numbers
        sorted_chrono_acts = sorted(
            raw_acts,
            key=lambda a: a.get("created_at") or "",
        )

        formatted_follow_ups: list[dict[str, Any]] = []
        for idx, act in enumerate(sorted_chrono_acts, start=1):
            parsed = parse_activity_record(
                act.get("activity_type"),
                act.get("description"),
                act.get("created_at"),
            )
            follow_up = {
                "id": act.get("id"),
                "sequence_number": idx,
                "activity_type": act.get("activity_type"),
                "activity_title": parsed["title"],
                "created_at": act.get("created_at"),
                "created_at_ist": parsed["created_at_ist"],
                "summary": parsed["summary"],
                "call_done_date": parsed["details"].get("call_done_date"),
                "call_done_date_formatted": parsed["details"].get("call_done_date_formatted"),
                "response": parsed["details"].get("response"),
                "workflow_status": parsed["details"].get("workflow_status"),
                "comments": parsed["details"].get("comments"),
                "other_fields": parsed["details"].get("other_fields") or {},
                "description": act.get("description") or "",
            }
            formatted_follow_ups.append(follow_up)

        # Presentation order: Newest follow-up first
        formatted_follow_ups.reverse()

        # Format reminders with dynamic Overdue detection
        now_utc = datetime.now(timezone.utc)
        formatted_reminders: list[dict[str, Any]] = []
        sorted_rems = sorted(
            raw_rems,
            key=lambda r: r.get("reminder_at") or "",
        )
        for rem in sorted_rems:
            stat = rem.get("status") or "pending"
            is_comp = str(stat).lower() in ("completed", "done", "cancelled", "dismissed")

            # Check overdue dynamically
            is_overdue = False
            rem_at_str = rem.get("reminder_at")
            if not is_comp and rem_at_str:
                try:
                    dt = datetime.fromisoformat(str(rem_at_str).replace("Z", "+00:00"))
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    if dt < now_utc:
                        is_overdue = True
                except Exception:
                    pass

            status_display = "overdue" if is_overdue else stat
            status_label = "Overdue" if is_overdue else translate_value(stat)

            formatted_reminders.append({
                "id": rem.get("id"),
                "lead_id": lead_id,
                "reminder_at": rem.get("reminder_at"),
                "reminder_at_ist": format_ist_datetime(rem.get("reminder_at")),
                "note": rem.get("note"),
                "status": status_display,
                "status_label": status_label,
                "created_at": rem.get("created_at"),
                "updated_at": rem.get("updated_at"),
                "is_completed": is_comp,
                "is_overdue": is_overdue,
            })

        # Latest activity timestamp
        latest_act_iso = None
        if formatted_follow_ups:
            latest_act_iso = formatted_follow_ups[0].get("created_at")
        elif lead.get("created_at"):
            latest_act_iso = lead.get("created_at")

        # Format lead-level fields
        lead_created_at = lead.get("created_at")
        lead_created_at_fmt = (
            format_readable_call_date(lead_created_at[:10])
            if lead_created_at
            else None
        )

        call_done = lead.get("call_done_date")
        call_done_fmt = format_readable_call_date(call_done)

        wf_stat = lead.get("workflow_status")
        wf_stat_label = translate_value(wf_stat) if wf_stat else None

        resp = lead.get("response")
        resp_label = translate_value(resp) if resp else None

        lead_groups.append({
            "lead_id": lead_id,
            "lead_name": sanitize_lead_name(lead.get("full_name")),
            "phone_number": sanitize_phone_number(lead.get("phone_number")),
            "campaign_id": lead.get("campaign_id"),
            "lead_created_at": lead_created_at,
            "lead_created_at_formatted": lead_created_at_fmt,
            "call_done_date": call_done,
            "call_done_date_formatted": call_done_fmt,
            "workflow_status": wf_stat,
            "workflow_status_label": wf_stat_label,
            "latest_response": resp,
            "latest_response_label": resp_label,
            "follow_up_count": len(formatted_follow_ups),
            "latest_activity_date": latest_act_iso,
            "latest_activity_date_ist": format_ist_datetime(latest_act_iso) if latest_act_iso else "—",
            "activities": formatted_follow_ups,
            "reminders": formatted_reminders,
            "has_reminders": len(formatted_reminders) > 0,
            "pending_reminders_count": len([r for r in formatted_reminders if not r["is_completed"]]),
        })

    # Sort lead groups by latest activity date (newest first)
    lead_groups.sort(
        key=lambda g: g.get("latest_activity_date") or "",
        reverse=True,
    )

    return lead_groups

