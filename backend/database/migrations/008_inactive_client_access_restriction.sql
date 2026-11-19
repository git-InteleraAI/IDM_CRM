-- =========================================================
-- INTELERA DM PORTAL
-- Migration: 008_inactive_client_access_restriction
-- Purpose: Restrict direct database access for inactive client accounts
-- =========================================================

-- Update the security definer helper to return a client ID ONLY
-- when the linked client company has status = 'active'.
-- If the client is 'inactive', this returns NULL, causing all
-- client-scoped RLS policies to evaluate to false (0 rows returned).

CREATE OR REPLACE FUNCTION public.current_user_client_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.client_id
    FROM public.profiles AS p
    JOIN public.clients AS c ON c.id = p.client_id
    WHERE p.id = (SELECT auth.uid())
      AND c.status = 'active'
    LIMIT 1;
$$;

-- Ensure execute privileges are granted to authenticated users
GRANT EXECUTE ON FUNCTION public.current_user_client_id() TO authenticated;
