-- Paywall + profile hardening.
-- Until now the paywall only existed in the browser (deleting the modal with DevTools unlocked everything) and
-- "profiles_update_own" let any signed-in user rewrite their own subscription_tier / pro_access_until.

-- 1) Users may never change billing columns on their own profile; only the server (service_role) / SQL editor can.
CREATE OR REPLACE FUNCTION public.protect_profile_billing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.subscription_tier := 'free';
      NEW.pro_access_until := NULL;
      NEW.has_used_trial := false;
    ELSE
      NEW.subscription_tier := OLD.subscription_tier;
      NEW.pro_access_until := OLD.pro_access_until;
      NEW.has_used_trial := OLD.has_used_trial;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_profile_billing() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_protect_billing ON public.profiles;
CREATE TRIGGER profiles_protect_billing
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_billing();

-- 2) Single source of truth for "may this user use the app?" (mirrors src/hooks/useSubscription.ts)
CREATE OR REPLACE FUNCTION public.has_app_access(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid AND r.role = 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = uid
        AND (p.subscription_tier = 'lifetime_pro'
             OR (p.subscription_tier = 'pro' AND p.pro_access_until IS NOT NULL AND p.pro_access_until > now()))
    )
    OR EXISTS (
      SELECT 1 FROM public.subscriptions s
      CROSS JOIN LATERAL (
        SELECT coalesce(
          s.next_billed_at, s.current_period_end,
          CASE WHEN s.status = 'trialing' AND s.current_period_start IS NOT NULL THEN s.current_period_start + interval '7 days' END,
          CASE WHEN s.status IN ('active', 'past_due') AND s.current_period_start IS NOT NULL THEN
            s.current_period_start + (CASE WHEN s.price_id LIKE '%yearly%' THEN interval '1 year' ELSE interval '1 month' END) END
        ) AS ends_at
      ) e
      WHERE s.user_id = uid
        AND (
          (s.status IN ('active', 'trialing', 'past_due') AND (e.ends_at IS NULL OR e.ends_at > now()))
          OR (s.status = 'canceled' AND e.ends_at IS NOT NULL AND e.ends_at > now())
        )
    );
$$;
REVOKE ALL ON FUNCTION public.has_app_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_app_access(uuid) TO authenticated, service_role;

-- 3) Enforce it on every table that holds journal data (restrictive = ANDed with the existing "own rows" policies).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trades','trade_reviews','accounts','strategies','discipline_rules','trading_goals',
                           'period_reviews','review_entries','analyses','analysis_shots']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS paywall_access ON public.%I', t);
      EXECUTE format(
        'CREATE POLICY paywall_access ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
        'USING ((SELECT public.has_app_access((SELECT auth.uid())))) '
        'WITH CHECK ((SELECT public.has_app_access((SELECT auth.uid()))))', t);
    END IF;
  END LOOP;
END $$;
