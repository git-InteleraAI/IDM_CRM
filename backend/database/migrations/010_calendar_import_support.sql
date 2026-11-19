-- ============================================================
-- Migration 010: Calendar Excel Import and Source Tracking Support
-- Purpose: Distinguish manually created vs. Excel-imported events
--          and ensure idempotent MERGE operations.
-- ============================================================

-- 1. Add source column with default 'manual'
ALTER TABLE public.client_calendar_events
    ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'manual';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'client_calendar_events_source_check'
          AND conrelid = 'public.client_calendar_events'::regclass
    ) THEN
        ALTER TABLE public.client_calendar_events
        ADD CONSTRAINT client_calendar_events_source_check
        CHECK (source IN ('manual', 'excel_import'));
    END IF;
END $$;

-- 2. Add import_key for idempotent repeated Excel imports
ALTER TABLE public.client_calendar_events
    ADD COLUMN IF NOT EXISTS import_key TEXT;

-- 3. Add performance indices
CREATE INDEX IF NOT EXISTS idx_calendar_events_client_date
    ON public.client_calendar_events(client_id, event_date);

CREATE INDEX IF NOT EXISTS idx_calendar_events_client_source
    ON public.client_calendar_events(client_id, source);

-- ============================================================
-- END OF MIGRATION 010
-- ============================================================
