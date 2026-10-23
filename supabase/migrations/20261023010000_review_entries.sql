-- Chart prediction entries captured from the Whiteboard into Daily/Weekly reviews.
CREATE TABLE IF NOT EXISTS public.review_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_type text NOT NULL CHECK (period_type IN ('daily', 'weekly')),
  period_start date NOT NULL,
  title text NOT NULL DEFAULT '',
  bias text,
  prediction text NOT NULL DEFAULT '',
  outcome text NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending', 'correct', 'partial', 'wrong')),
  result text NOT NULL DEFAULT '',
  image text,
  result_image text,
  has_result_image boolean GENERATED ALWAYS AS (result_image IS NOT NULL) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.review_entries TO authenticated;
GRANT ALL ON public.review_entries TO service_role;
ALTER TABLE public.review_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "review_entries_select_own" ON public.review_entries FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "review_entries_insert_own" ON public.review_entries FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "review_entries_update_own" ON public.review_entries FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "review_entries_delete_own" ON public.review_entries FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS review_entries_user_period_idx ON public.review_entries (user_id, period_type, period_start DESC);
CREATE TRIGGER review_entries_set_updated_at BEFORE UPDATE ON public.review_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
