-- =========================================================
-- INTELERA DM PORTAL
-- Migration: 009_campaign_sync_locks
-- Purpose: Campaign synchronization lock management
-- =========================================================

-- 1. CAMPAIGN SYNC LOCKS TABLE
-- Tracks active campaign synchronization leases.
CREATE TABLE IF NOT EXISTS public.campaign_sync_locks (
    campaign_id UUID PRIMARY KEY
        REFERENCES public.campaigns(id) ON DELETE CASCADE,
    lock_token UUID NOT NULL,
    locked_until TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for lease expiry queries
CREATE INDEX IF NOT EXISTS idx_campaign_sync_locks_locked_until
    ON public.campaign_sync_locks (locked_until);

-- Enable Row Level Security on the lock table
ALTER TABLE public.campaign_sync_locks ENABLE ROW LEVEL SECURITY;

-- 2. ATOMIC LOCK ACQUISITION
-- Atomically acquires a lock if none exists or if the existing lease has expired.
CREATE OR REPLACE FUNCTION public.acquire_campaign_sync_lock(
    p_campaign_id UUID,
    p_lock_token UUID,
    p_lease_seconds INTEGER DEFAULT 900
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_locked_until TIMESTAMPTZ;
BEGIN
    IF p_lease_seconds IS NULL OR p_lease_seconds <= 0 THEN
        RAISE EXCEPTION 'Lease duration must be greater than zero';
    END IF;

    v_locked_until :=
        pg_catalog.clock_timestamp()
        + pg_catalog.make_interval(secs => p_lease_seconds);

    INSERT INTO public.campaign_sync_locks (
        campaign_id,
        lock_token,
        locked_until,
        created_at
    )
    VALUES (
        p_campaign_id,
        p_lock_token,
        v_locked_until,
        pg_catalog.clock_timestamp()
    )
    ON CONFLICT (campaign_id) DO UPDATE
    SET
        lock_token = EXCLUDED.lock_token,
        locked_until = EXCLUDED.locked_until,
        created_at = EXCLUDED.created_at
    WHERE public.campaign_sync_locks.locked_until
        < pg_catalog.clock_timestamp();

    RETURN FOUND;
END;
$$;

-- 3. TOKEN-VERIFIED LOCK RELEASE
-- Releases the lock only if the provided token matches the current lock holder.
CREATE OR REPLACE FUNCTION public.release_campaign_sync_lock(
    p_campaign_id UUID,
    p_lock_token UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_released BOOLEAN := FALSE;
BEGIN
    DELETE FROM public.campaign_sync_locks
    WHERE campaign_id = p_campaign_id
      AND lock_token = p_lock_token;

    IF FOUND THEN
        v_released := TRUE;
    END IF;

    RETURN v_released;
END;
$$;

-- 4. PERMISSIONS & ACCESS CONTROL
REVOKE ALL ON TABLE public.campaign_sync_locks FROM PUBLIC;
REVOKE ALL ON TABLE public.campaign_sync_locks FROM anon;
REVOKE ALL ON TABLE public.campaign_sync_locks FROM authenticated;

REVOKE ALL ON FUNCTION public.acquire_campaign_sync_lock(UUID, UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.acquire_campaign_sync_lock(UUID, UUID, INTEGER) FROM anon;
REVOKE ALL ON FUNCTION public.acquire_campaign_sync_lock(UUID, UUID, INTEGER) FROM authenticated;

REVOKE ALL ON FUNCTION public.release_campaign_sync_lock(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_campaign_sync_lock(UUID, UUID) FROM anon;
REVOKE ALL ON FUNCTION public.release_campaign_sync_lock(UUID, UUID) FROM authenticated;

-- Service role has full access to manage synchronization locks
GRANT ALL ON TABLE public.campaign_sync_locks TO service_role;
GRANT EXECUTE ON FUNCTION public.acquire_campaign_sync_lock(UUID, UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_campaign_sync_lock(UUID, UUID) TO service_role;

-- =========================================================
-- END OF MIGRATION 009
-- =========================================================
