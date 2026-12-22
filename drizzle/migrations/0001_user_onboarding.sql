-- Onboarding answers: exactly one row per account (the primary key rules out duplicates).
-- Each question is its own column, so channels, markets, platforms, experience and goals can be counted directly.
CREATE TABLE IF NOT EXISTS public.user_onboarding (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  discovery_source text CHECK (discovery_source IN ('youtube','tiktok','instagram','x','google','friend','community','other')),
  experience_level text CHECK (experience_level IN ('just_started','lt_6m','6_12m','1_2y','2_5y','5y_plus')),
  markets text[] NOT NULL DEFAULT '{}' CHECK (cardinality(markets) <= 6 AND markets <@ ARRAY['futures','forex','stocks','crypto','options','other']::text[]),
  platforms text[] NOT NULL DEFAULT '{}' CHECK (cardinality(platforms) <= 9 AND platforms <@ ARRAY['tradovate','topstepx','rithmic','ninjatrader','tradelocker','binance','hyperliquid','tradingview','other']::text[]),
  goals text[] NOT NULL DEFAULT '{}' CHECK (cardinality(goals) <= 6 AND goals <@ ARRAY['discipline','performance','mistakes','statistics','consistency','habits']::text[]),
  current_step smallint NOT NULL DEFAULT 1 CHECK (current_step BETWEEN 1 AND 7),
  onboarding_completed boolean NOT NULL DEFAULT false,
  skipped boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- People can read and write only their own row. Admin analytics read it server-side with the service role.
REVOKE ALL ON public.user_onboarding FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_onboarding TO authenticated;
GRANT ALL ON public.user_onboarding TO service_role;
ALTER TABLE public.user_onboarding ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_onboarding_select_own ON public.user_onboarding;
DROP POLICY IF EXISTS user_onboarding_insert_own ON public.user_onboarding;
DROP POLICY IF EXISTS user_onboarding_update_own ON public.user_onboarding;
CREATE POLICY user_onboarding_select_own ON public.user_onboarding FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY user_onboarding_insert_own ON public.user_onboarding FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY user_onboarding_update_own ON public.user_onboarding FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.touch_user_onboarding()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS user_onboarding_touch ON public.user_onboarding;
CREATE TRIGGER user_onboarding_touch BEFORE UPDATE ON public.user_onboarding
  FOR EACH ROW EXECUTE FUNCTION public.touch_user_onboarding();

-- make the API see the new table right away
NOTIFY pgrst, 'reload schema';
