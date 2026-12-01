from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from app.core.supabase_admin import get_supabase_admin_client
from app.services.google_sheets_service import (
    GoogleSheetsService,
    REQUIRED_CANONICAL_FIELDS,
    detect_header_row,
    normalize_header,
)


BATCH_SIZE = 100
SYNC_LOCK_LEASE_SECONDS = 900

SOURCE_FIELDS = [
    "full_name",
    "phone_number",
    "email",
    "area",
    "created_time",
    "platform",
    "meta_campaign_id",
    "meta_campaign_name",
    "ad_id",
    "ad_name",
    "adset_id",
    "adset_name",
    "form_id",
    "form_name",
    "source_status",
    "priority",
    "raw_data",
]


def clean_value(value: Any) -> str | None:
    if value is None:
        return None

    cleaned = str(value).strip()
    return cleaned if cleaned else None


def is_dummy_test_lead(row: dict) -> bool:
    for value in row.values():
        if value is not None and "<test lead:" in str(value).lower():
            return True

    for k, v in row.items():
        if "email" in str(k).lower():
            email_val = clean_value(v)
            if email_val and email_val.strip().lower() == "test@meta.com":
                return True

    return False


def parse_created_time(value: str | None) -> str | None:
    if not value:
        return None

    cleaned = str(value).strip()
    if not cleaned:
        return None

    try:
        parsed = datetime.fromisoformat(
            cleaned.replace("Z", "+00:00")
        )

        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)

        return parsed.isoformat()

    except ValueError:
        return None


def map_sheet_row(
    headers: list,
    values: list,
    campaign_id: str,
) -> dict | None:

    raw_data: dict[str, Any] = {}
    normalized_source: dict[str, Any] = {}

    for index, header in enumerate(headers):
        val = values[index] if index < len(values) else ""
        raw_header = str(header).strip()
        if raw_header:
            raw_data[raw_header] = val

        norm_key = normalize_header(header)
        # Deterministically preserve the first occurrence with non-empty content
        if norm_key:
            if norm_key not in normalized_source or (not normalized_source[norm_key] and val):
                normalized_source[norm_key] = val

    # Resolve required canonical fields using aliases
    def get_canonical(field: str) -> str | None:
        aliases = REQUIRED_CANONICAL_FIELDS.get(field, {field})
        for alias in aliases:
            if alias in normalized_source:
                val = clean_value(normalized_source[alias])
                if val is not None:
                    return val
        return None

    source_lead_id = get_canonical("id")
    if not source_lead_id:
        return None

    full_name = get_canonical("full_name")

    # Skip duplicate header rows if any appear in the sheet body
    if (
        full_name
        and normalize_header(source_lead_id) in REQUIRED_CANONICAL_FIELDS["id"]
        and normalize_header(full_name) in REQUIRED_CANONICAL_FIELDS["full_name"]
    ):
        return None

    phone = get_canonical("phone_number")
    if phone and phone.lower().startswith("p:"):
        phone = phone[2:].strip() or None

    email = get_canonical("email")
    created_time_raw = get_canonical("created_time")

    # Skip single-cell banner/title rows that only populate column A without lead details
    if not any((full_name, phone, email, created_time_raw)):
        return None

    # Generic area / location fallback resolution
    area_value = None
    for area_key in (
        "area",
        "city",
        "location",
        "region",
        "which_area_do_you_need_the_cleaning_service_in",
    ):
        if area_key in normalized_source:
            candidate = clean_value(normalized_source[area_key])
            if candidate:
                area_value = candidate
                break

    if not area_value:
        for k, v in normalized_source.items():
            if ("area" in k or "location" in k or "city" in k) and v:
                candidate = clean_value(v)
                if candidate:
                    area_value = candidate
                    break

    return {
        "campaign_id": campaign_id,
        "source_lead_id": source_lead_id,
        "full_name": full_name,
        "phone_number": phone,
        "email": email,
        "area": area_value,
        "created_time": parse_created_time(created_time_raw),
        "platform": clean_value(
            normalized_source.get("platform")
        ),
        "meta_campaign_id": clean_value(
            normalized_source.get("campaign_id") or normalized_source.get("meta_campaign_id")
        ),
        "meta_campaign_name": clean_value(
            normalized_source.get("campaign_name") or normalized_source.get("meta_campaign_name")
        ),
        "ad_id": clean_value(normalized_source.get("ad_id")),
        "ad_name": clean_value(normalized_source.get("ad_name")),
        "adset_id": clean_value(normalized_source.get("adset_id")),
        "adset_name": clean_value(normalized_source.get("adset_name")),
        "form_id": clean_value(normalized_source.get("form_id")),
        "form_name": clean_value(normalized_source.get("form_name")),
        "source_status": clean_value(
            normalized_source.get("lead_status") or normalized_source.get("source_status")
        ),
        "priority": clean_value(
            normalized_source.get("priority")
        ),
        "raw_data": raw_data,
    }


class LeadSyncService:

    def __init__(self):
        self.db = get_supabase_admin_client()
        self.google = GoogleSheetsService()

    def _acquire_lock(
        self,
        campaign_id: str,
        lock_token: str,
    ) -> bool:

        response = self.db.rpc(
            "acquire_campaign_sync_lock",
            {
                "p_campaign_id": campaign_id,
                "p_lock_token": lock_token,
                "p_lease_seconds": SYNC_LOCK_LEASE_SECONDS,
            },
        ).execute()

        result = response.data

        if isinstance(result, list):
            return bool(result[0]) if result else False

        return bool(result)

    def _release_lock(
        self,
        campaign_id: str,
        lock_token: str,
    ) -> None:

        self.db.rpc(
            "release_campaign_sync_lock",
            {
                "p_campaign_id": campaign_id,
                "p_lock_token": lock_token,
            },
        ).execute()

    def _get_existing_ids(
        self,
        campaign_id: str,
        source_ids: list[str],
    ) -> set[str]:

        existing = set()

        for start in range(0, len(source_ids), BATCH_SIZE):
            batch = source_ids[start:start + BATCH_SIZE]

            response = (
                self.db.table("leads")
                .select("source_lead_id")
                .eq("campaign_id", campaign_id)
                .in_("source_lead_id", batch)
                .execute()
            )

            existing.update(
                row["source_lead_id"]
                for row in (response.data or [])
            )

        return existing

    def sync_campaign(
        self,
        campaign_id: str,
        trigger_type: str = "manual",
    ) -> dict:
        """Synchronize one campaign and record what triggered the run."""

        if trigger_type not in {"manual", "scheduled"}:
            raise ValueError(
                "trigger_type must be either 'manual' or 'scheduled'."
            )

        log_id = None
        created_count = 0
        updated_count = 0

        skipped_test_count = 0
        skipped_invalid_count = 0

        lock_token = str(uuid4())
        lock_acquired = False

        try:
            # 1. Retrieve and validate campaign and client status.
            campaign_response = (
                self.db.table("campaigns")
                .select(
                    "id,name,status,client_id,sheet_url,spreadsheet_id,worksheet_gid,clients!inner(status)"
                )
                .eq("id", campaign_id)
                .single()
                .execute()
            )

            campaign = campaign_response.data

            if not campaign:
                raise ValueError("Campaign was not found.")

            if campaign["status"] != "active":
                raise ValueError(
                    "Only active campaigns can be synchronized."
                )

            client_info = campaign.get("clients")
            if isinstance(client_info, list) and client_info:
                client_status = client_info[0].get("status")
            elif isinstance(client_info, dict):
                client_status = client_info.get("status")
            else:
                client_resp = (
                    self.db.table("clients")
                    .select("status")
                    .eq("id", campaign.get("client_id"))
                    .single()
                    .execute()
                )
                client_status = client_resp.data.get("status") if client_resp.data else None

            if client_status != "active":
                raise ValueError(
                    "Cannot synchronize a campaign belonging to an inactive client."
                )

            # 2. Acquire database-level campaign lock.
            lock_acquired = self._acquire_lock(
                campaign_id,
                lock_token,
            )

            if not lock_acquired:
                raise RuntimeError(
                    "A synchronization is already running for this campaign. "
                    "Please wait until it finishes before trying again."
                )

            # 3. Create sync log after acquiring the lock.
            log_response = (
                self.db.table("sync_logs")
                .insert({
                    "campaign_id": campaign_id,
                    "status": "running",
                    "trigger_type": trigger_type,
                    "created_count": 0,
                    "updated_count": 0,
                })
                .execute()
            )

            log_id = log_response.data[0]["id"]

            # 4. Validate Google Sheets URL.
            details = self.google.extract_spreadsheet_details(
                campaign["sheet_url"]
            )

            if details["spreadsheet_id"] != campaign["spreadsheet_id"]:
                raise ValueError(
                    "Campaign spreadsheet URL and stored spreadsheet ID do not match."
                )

            # 5. Retrieve spreadsheet metadata.
            metadata = self.google.get_spreadsheet_metadata(
                campaign["spreadsheet_id"]
            )

            worksheets = metadata.get("sheets", [])
            selected_gid = campaign.get("worksheet_gid") or details.get("worksheet_gid")

            if selected_gid:
                worksheet = next(
                    (
                        item for item in worksheets
                        if str(item["properties"]["sheetId"])
                        == str(selected_gid)
                    ),
                    None,
                )
            else:
                worksheet = worksheets[0] if worksheets else None

            if worksheet is None:
                available_tabs = ", ".join(
                    f"'{item['properties']['title']}' (gid={item['properties']['sheetId']})"
                    for item in worksheets
                ) or "(none)"
                raise ValueError(
                    f"The configured worksheet (gid={selected_gid}) could not be found "
                    f"in spreadsheet '{campaign['spreadsheet_id']}'. "
                    f"Available worksheets: [{available_tabs}]."
                )

            worksheet_name = worksheet["properties"]["title"]
            worksheet_gid = str(worksheet["properties"]["sheetId"])

            # 6. Fetch worksheet data.
            sheet_rows = self.google.get_worksheet_data(
                campaign["spreadsheet_id"],
                worksheet_name,
            )

            if not sheet_rows:
                raise ValueError(
                    f"The selected worksheet '{worksheet_name}' (gid={worksheet_gid}) "
                    f"in spreadsheet '{campaign['spreadsheet_id']}' is empty."
                )

            header_row_idx, headers, missing_headers = detect_header_row(sheet_rows)

            if missing_headers:
                detected_preview = ", ".join(h for h in headers if h) or "(none)"
                raise ValueError(
                    f"Missing required spreadsheet headers: {', '.join(missing_headers)}. "
                    f"Spreadsheet ID: '{campaign['spreadsheet_id']}', "
                    f"Worksheet: '{worksheet_name}' (gid={worksheet_gid}), "
                    f"Evaluated header row: {header_row_idx + 1}, "
                    f"Detected headers: [{detected_preview}]."
                )

            # 7. Map and validate lead rows (both above and below the detected header row).
            mapped_leads = []
            total_data_rows = 0

            for row_idx, values in enumerate(sheet_rows):
                if row_idx == header_row_idx:
                    continue

                if not any(clean_value(v) is not None for v in values):
                    continue

                total_data_rows += 1

                mapped = map_sheet_row(
                    headers,
                    values,
                    campaign_id,
                )

                if mapped is None:
                    skipped_invalid_count += 1
                    continue

                mapped_leads.append(mapped)

            # Avoid duplicate source IDs within one worksheet.
            unique_leads = {}

            for lead in mapped_leads:
                unique_leads[lead["source_lead_id"]] = lead

            mapped_leads = list(unique_leads.values())

            source_ids = [
                lead["source_lead_id"]
                for lead in mapped_leads
            ]

            # 8. Identify existing leads.
            existing_ids = (
                self._get_existing_ids(campaign_id, source_ids)
                if source_ids
                else set()
            )

            created_count = sum(
                1 for source_id in source_ids
                if source_id not in existing_ids
            )

            updated_count = sum(
                1 for source_id in source_ids
                if source_id in existing_ids
            )

            # 9. Upsert source-owned fields only.
            for start in range(0, len(mapped_leads), BATCH_SIZE):
                batch = mapped_leads[start:start + BATCH_SIZE]

                self.db.table("leads").upsert(
                    batch,
                    on_conflict="campaign_id,source_lead_id",
                ).execute()

            # 10. Update campaign sync timestamp.
            completed_at = datetime.now(timezone.utc).isoformat()

            self.db.table("campaigns").update({
                "last_synced_at": completed_at,
                "updated_at": completed_at,
            }).eq("id", campaign_id).execute()

            # 11. Mark sync log successful.
            self.db.table("sync_logs").update({
                "status": "success",
                "created_count": created_count,
                "updated_count": updated_count,
                "error_message": None,
            }).eq("id", log_id).execute()

            return {
                "success": True,
                "campaign_id": campaign_id,
                "campaign_name": campaign["name"],
                "worksheet": worksheet_name,
                "total_sheet_data_rows": total_data_rows,
                "created_count": created_count,
                "updated_count": updated_count,
                "skipped_test_leads": skipped_test_count,
                "skipped_invalid_rows": skipped_invalid_count,
                "sync_log_id": log_id,
                "trigger_type": trigger_type,
            }

        except Exception as exc:

            if log_id:
                try:
                    self.db.table("sync_logs").update({
                        "status": "failed",
                        "created_count": created_count,
                        "updated_count": updated_count,
                        "error_message": str(exc)[:4000],
                    }).eq("id", log_id).execute()

                except Exception:
                    pass

            raise

        finally:

            # 12. Always release the lock after the sync attempt.
            if lock_acquired:
                try:
                    self._release_lock(
                        campaign_id,
                        lock_token,
                    )
                except Exception:
                    # The 15-minute lease provides a recovery fallback.
                    pass
