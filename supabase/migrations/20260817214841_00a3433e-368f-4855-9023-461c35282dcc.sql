CREATE TABLE public.discipline_rules (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL,
  is_critical boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.discipline_rules TO authenticated;
GRANT ALL ON public.discipline_rules TO service_role;

ALTER TABLE public.discipline_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY discipline_rules_select_own ON public.discipline_rules FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY discipline_rules_insert_own ON public.discipline_rules FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY discipline_rules_update_own ON public.discipline_rules FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY discipline_rules_delete_own ON public.discipline_rules FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX discipline_rules_user_idx ON public.discipline_rules (user_id, sort_order);

CREATE TRIGGER discipline_rules_set_updated_at
  BEFORE UPDATE ON public.discipline_rules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TABLE public.trade_reviews (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trade_id uuid NOT NULL,
  followed_rule_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  broken_rule_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  reflection text,
  compliant boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trade_reviews TO authenticated;
GRANT ALL ON public.trade_reviews TO service_role;

ALTER TABLE public.trade_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY trade_reviews_select_own ON public.trade_reviews FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY trade_reviews_insert_own ON public.trade_reviews FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY trade_reviews_update_own ON public.trade_reviews FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY trade_reviews_delete_own ON public.trade_reviews FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE UNIQUE INDEX trade_reviews_user_trade_uidx ON public.trade_reviews (user_id, trade_id);

CREATE TRIGGER trade_reviews_set_updated_at
  BEFORE UPDATE ON public.trade_reviews
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();