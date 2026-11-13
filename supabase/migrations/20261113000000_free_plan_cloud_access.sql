-- Free plan: the journal (trades, accounts, reviews, goals, analyses, discipline data) is free and must sync to the
-- cloud for every account, so the old "paid plan only" restrictive policy is replaced by one that only blocks banned
-- accounts. Pro-only features (backtesting, discipline page, session breakdown, appearance) are gated in the app.

CREATE OR REPLACE FUNCTION public.account_not_banned(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles b WHERE b.id = uid AND b.is_banned);
$$;
REVOKE ALL ON FUNCTION public.account_not_banned(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_not_banned(uuid) TO authenticated, service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trades','trade_reviews','accounts','strategies','discipline_rules','trading_goals',
                           'period_reviews','review_entries','analyses','analysis_shots']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS paywall_access ON public.%I', t);
      EXECUTE format('DROP POLICY IF EXISTS account_not_banned ON public.%I', t);
      EXECUTE format(
        'CREATE POLICY account_not_banned ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
        'USING ((SELECT public.account_not_banned((SELECT auth.uid())))) '
        'WITH CHECK ((SELECT public.account_not_banned((SELECT auth.uid()))))', t);
    END IF;
  END LOOP;
END $$;
