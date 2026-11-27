-- Free plan: at most 3 active (non-archived) trading accounts. Pro, lifetime, admins, temporary Pro and the legacy
-- 7-day welcome trial are unlimited. Accounts people already have are never touched: only NEW account rows are checked.
-- (Archived accounts do not count; the app keeps that flag inside the `status` JSON.)

CREATE OR REPLACE FUNCTION public.has_pro_access(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = uid AND p.subscription_tier = 'lifetime_pro')
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = uid AND p.subscription_tier = 'pro' AND p.pro_access_until > now())
    OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid AND r.role::text = 'admin')
    OR EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.user_id = uid
        AND (
          (s.status IN ('active', 'trialing', 'past_due') AND coalesce(s.next_billed_at, s.current_period_end, now() + interval '1 day') > now())
          OR (s.status = 'canceled' AND coalesce(s.next_billed_at, s.current_period_end) > now())
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = uid
        AND p.created_at < timestamptz '2026-11-27 07:00:00+00'
        AND p.created_at + interval '7 days' > now()
    );
$$;
REVOKE ALL ON FUNCTION public.has_pro_access(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_pro_access(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_free_account_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  n integer;
BEGIN
  -- server-side tools (service role) are not limited; an existing row being upserted is not a new account
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = NEW.id) THEN RETURN NEW; END IF;
  IF NEW.status IS NOT NULL AND NEW.status LIKE '%"archived":true%' THEN RETURN NEW; END IF;
  IF public.has_pro_access(NEW.user_id) THEN RETURN NEW; END IF;

  SELECT count(*) INTO n
  FROM public.accounts a
  WHERE a.user_id = NEW.user_id
    AND (a.status IS NULL OR a.status NOT LIKE '%"archived":true%');

  IF n >= 3 THEN
    RAISE EXCEPTION 'free_plan_account_limit: the free plan allows up to 3 accounts' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_free_account_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_free_account_limit ON public.accounts;
CREATE TRIGGER enforce_free_account_limit
  BEFORE INSERT ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_free_account_limit();
