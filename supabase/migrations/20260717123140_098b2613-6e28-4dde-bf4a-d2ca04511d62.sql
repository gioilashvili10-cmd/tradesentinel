
-- Lock down SECURITY DEFINER function exposure
REVOKE ALL ON FUNCTION public.admin_grant_lifetime_pro(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_lifetime_pro(text) TO service_role;

-- has_role must remain executable by authenticated so RLS policies that call it work,
-- but revoke from PUBLIC/anon so it isn't reachable by unauthenticated callers.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
