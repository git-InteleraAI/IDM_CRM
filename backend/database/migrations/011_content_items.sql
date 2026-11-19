-- ============================================================
-- Migration 011: Reels & Posts Content Items Management
-- Purpose: Complete Instagram Reels & Posts management for IntelEra DM Portal
--          with Admin Content Studio and Client Portal read-only viewing.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.content_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    client_id UUID NOT NULL
        REFERENCES public.clients(id) ON DELETE CASCADE,

    title VARCHAR(250) NOT NULL,

    description TEXT,

    content_type VARCHAR(20) NOT NULL,

    platform VARCHAR(20) NOT NULL DEFAULT 'instagram',

    status VARCHAR(20) NOT NULL DEFAULT 'editing',

    scheduled_date DATE,

    published_url TEXT,

    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT content_items_type_check
    CHECK (content_type IN ('reel', 'post')),

    CONSTRAINT content_items_platform_check
    CHECK (platform = 'instagram'),

    CONSTRAINT content_items_status_check
    CHECK (status IN ('editing', 'review', 'approved', 'published')),

    CONSTRAINT content_items_published_url_check
    CHECK (status != 'published' OR (published_url IS NOT NULL AND length(trim(published_url)) > 0))
);

-- Performance indices
CREATE INDEX IF NOT EXISTS idx_content_items_client_id
    ON public.content_items(client_id);

CREATE INDEX IF NOT EXISTS idx_content_items_client_status
    ON public.content_items(client_id, status);

CREATE INDEX IF NOT EXISTS idx_content_items_client_date
    ON public.content_items(client_id, scheduled_date);

CREATE INDEX IF NOT EXISTS idx_content_items_client_type
    ON public.content_items(client_id, content_type);

-- Enable Row Level Security
ALTER TABLE public.content_items
    ENABLE ROW LEVEL SECURITY;

-- 1. Admins have full access to manage all content items
DROP POLICY IF EXISTS "Admins can manage content items"
    ON public.content_items;

CREATE POLICY "Admins can manage content items"
    ON public.content_items
    FOR ALL
    TO authenticated
    USING (
        public.current_user_role() = 'admin'
    )
    WITH CHECK (
        public.current_user_role() = 'admin'
    );

-- 2. Client users can only view their own client's content items
DROP POLICY IF EXISTS "Clients can view their own content items"
    ON public.content_items;

CREATE POLICY "Clients can view their own content items"
    ON public.content_items
    FOR SELECT
    TO authenticated
    USING (
        client_id = public.current_user_client_id()
    );

-- Grant privileges
GRANT ALL ON public.content_items TO authenticated;
GRANT ALL ON public.content_items TO service_role;

-- ============================================================
-- END OF MIGRATION 011
-- ============================================================
