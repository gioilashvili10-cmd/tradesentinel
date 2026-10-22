-- Daily / weekly trading reviews (one row per user + period).
CREATE TABLE IF NOT EXISTS public.period_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_type text NOT NULL CHECK (period_type IN ('daily', 'weekly')),
  period_start date NOT NULL,
  rating integer CHECK (rating BETWEEN 1 AND 5),
  mood text,
  went_well text NOT NULL DEFAULT '',
  mistakes text NOT NULL DEFAULT '',
  lessons text NOT NULL DEFAULT '',
  plan text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, period_type, period_start)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.period_reviews TO authenticated;
GRANT ALL ON public.period_reviews TO service_role;
ALTER TABLE public.period_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "period_reviews_select_own" ON public.period_reviews FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "period_reviews_insert_own" ON public.period_reviews FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "period_reviews_update_own" ON public.period_reviews FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "period_reviews_delete_own" ON public.period_reviews FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS period_reviews_user_period_idx ON public.period_reviews (user_id, period_type, period_start DESC);
CREATE TRIGGER period_reviews_set_updated_at BEFORE UPDATE ON public.period_reviews FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
