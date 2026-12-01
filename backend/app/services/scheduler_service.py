import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from apscheduler.schedulers.background import BackgroundScheduler

from app.core.supabase_admin import get_supabase_admin_client
from app.services.google_sheets_service import GoogleSheetsError
from app.services.lead_sync_service import LeadSyncService


logger = logging.getLogger("uvicorn.error")

SCHEDULER_POLL_SECONDS = 60
BASE_FAILURE_BACKOFF_SECONDS = 300  # 5 minutes
MAX_FAILURE_BACKOFF_SECONDS = 3600  # 1 hour

# Tracks consecutive failures per campaign_id so failing campaigns back off
# instead of spamming logs and sync_logs every 60 seconds.
_campaign_failure_state: dict[str, dict[str, Any]] = {}

# Tracks campaigns currently skipped due to an active DB lock so identical
# lock-contention warnings are not repeated every 60 seconds.
_campaign_lock_contention: set[str] = set()


def reset_scheduler_state() -> None:
    """Clear in-memory failure backoff and lock contention state."""
    _campaign_failure_state.clear()
    _campaign_lock_contention.clear()


def reset_scheduler_failure_state() -> None:
    """Clear in-memory failure backoff and contention state (for tests)."""
    reset_scheduler_state()


def _compute_backoff_seconds(consecutive_failures: int) -> int:
    exponent = max(0, consecutive_failures - 1)
    return min(BASE_FAILURE_BACKOFF_SECONDS * (2 ** exponent), MAX_FAILURE_BACKOFF_SECONDS)


def _record_campaign_failure(
    campaign_id: str,
    campaign_name: str,
    exc: Exception,
    now: datetime,
    unexpected: bool = False,
) -> None:
    _campaign_lock_contention.discard(campaign_id)
    prev_state = _campaign_failure_state.get(campaign_id)
    consecutive = (prev_state["consecutive_failures"] + 1) if prev_state else 1
    backoff_seconds = _compute_backoff_seconds(consecutive)
    next_retry_at = now + timedelta(seconds=backoff_seconds)
    error_msg = str(exc)
    is_new_error = not prev_state or prev_state.get("last_error") != error_msg

    _campaign_failure_state[campaign_id] = {
        "consecutive_failures": consecutive,
        "next_retry_at": next_retry_at,
        "last_error": error_msg,
    }

    if is_new_error:
        if unexpected:
            logger.exception(
                "Automatic synchronization failed unexpectedly for campaign %s (attempt %s). "
                "Next retry in %ss.",
                campaign_name,
                consecutive,
                backoff_seconds,
            )
        else:
            logger.error(
                "Automatic synchronization failed for campaign %s (attempt %s). "
                "Next retry in %ss. Reason: %s",
                campaign_name,
                consecutive,
                backoff_seconds,
                error_msg,
            )
    else:
        logger.warning(
            "Automatic synchronization still failing for campaign %s (attempt %s). "
            "Next retry in %ss.",
            campaign_name,
            consecutive,
            backoff_seconds,
        )


def parse_timestamp(value: str | None) -> datetime | None:
    if not value:
        return None

    try:
        parsed = datetime.fromisoformat(
            value.replace("Z", "+00:00")
        )

        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)

        return parsed

    except (ValueError, TypeError):
        logger.exception("Invalid campaign timestamp: %s", value)
        return None


def run_due_campaign_syncs():
    """
    Find active campaigns whose configured sync interval has elapsed
    and synchronize them independently of browser sessions.
    """

    logger.info("Checking campaigns due for synchronization.")

    try:
        db = get_supabase_admin_client()

        response = (
            db.table("campaigns")
            .select(
                "id,name,status,client_id,last_synced_at,created_at,"
                "sync_interval_minutes,clients!inner(status)"
            )
            .eq("status", "active")
            .eq("clients.status", "active")
            .execute()
        )

        campaigns = response.data or []

    except Exception:
        logger.exception("Unable to retrieve active campaigns.")
        return

    now = datetime.now(timezone.utc)

    for campaign in campaigns:

        campaign_id = campaign["id"]
        campaign_name = campaign["name"]

        try:
            interval_minutes = int(
                campaign["sync_interval_minutes"]
            )

            if interval_minutes < 1:
                logger.warning(
                    "Invalid sync interval for campaign %s",
                    campaign_name,
                )
                continue

            # Use the last successful sync timestamp.
            # For a campaign never synchronized, use its creation time.
            reference_timestamp = (
                campaign.get("last_synced_at")
                or campaign.get("created_at")
            )

            last_sync_time = parse_timestamp(reference_timestamp)

            if last_sync_time is None:
                logger.warning(
                    "No valid sync reference time for campaign %s",
                    campaign_name,
                )
                continue

            elapsed_seconds = (
                now - last_sync_time
            ).total_seconds()

            required_seconds = interval_minutes * 60

            if elapsed_seconds < required_seconds:
                continue

            failure_state = _campaign_failure_state.get(campaign_id)
            if failure_state and now < failure_state["next_retry_at"]:
                continue

            logger.info(
                "Campaign %s is due for synchronization.",
                campaign_name,
            )

            service = LeadSyncService()

            result = service.sync_campaign(campaign_id, trigger_type="scheduled")

            # Clear any prior failure backoff and lock contention after a successful sync.
            _campaign_failure_state.pop(campaign_id, None)
            _campaign_lock_contention.discard(campaign_id)

            logger.info(
                "Campaign %s synchronized successfully. "
                "Created: %s, Updated: %s",
                campaign_name,
                result["created_count"],
                result["updated_count"],
            )

        except RuntimeError as exc:
            # Another sync (manual or another instance) holds the campaign lock.
            # Do not treat lock contention as a sync failure or update backoff.
            if campaign_id not in _campaign_lock_contention:
                _campaign_lock_contention.add(campaign_id)
                logger.warning(
                    "Sync skipped for campaign %s: %s",
                    campaign_name,
                    exc,
                )
            else:
                logger.debug(
                    "Sync still skipped for campaign %s while active lock is held.",
                    campaign_name,
                )

        except (ValueError, GoogleSheetsError) as exc:
            _record_campaign_failure(
                campaign_id,
                campaign_name,
                exc,
                now,
                unexpected=False,
            )

        except Exception as exc:
            _record_campaign_failure(
                campaign_id,
                campaign_name,
                exc,
                now,
                unexpected=True,
            )


scheduler = BackgroundScheduler(timezone="UTC")


def start_scheduler():
    if scheduler.running:
        logger.info("Automatic synchronization scheduler is already running.")
        return

    scheduler.add_job(
        run_due_campaign_syncs,
        trigger="interval",
        seconds=SCHEDULER_POLL_SECONDS,
        id="campaign_auto_sync",
        name="Automatic Campaign Synchronization",
        max_instances=1,
        coalesce=True,
        misfire_grace_time=30,
        replace_existing=True,
    )

    scheduler.start()

    logger.info(
        "Automatic synchronization scheduler started. "
        "Polling interval: %s seconds.",
        SCHEDULER_POLL_SECONDS,
    )


def stop_scheduler():
    if scheduler.running:
        try:
            scheduler.shutdown(wait=False)
            logger.info("Automatic synchronization scheduler stopped.")
        except Exception:
            logger.exception("Error while stopping synchronization scheduler.")
    reset_scheduler_state()
