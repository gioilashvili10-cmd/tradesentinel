-- Chart analyses: one named "file" per analysis, holding many screenshots (Notion-style).
CREATE TABLE IF NOT EXISTS public.analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'correct', 'incorrect', 'partial', 'no_prediction')),
  day date NOT NULL DEFAULT current_date,
  bias text,
  notes text NOT NULL DEFAULT '',
  result text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.analyses TO authenticated;
GRANT ALL ON public.analyses TO service_role;
ALTER TABLE public.analyses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "analyses_select_own" ON public.analyses;
CREATE POLICY "analyses_select_own" ON public.analyses FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "analyses_insert_own" ON public.analyses;
CREATE POLICY "analyses_insert_own" ON public.analyses FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "analyses_update_own" ON public.analyses;
CREATE POLICY "analyses_update_own" ON public.analyses FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "analyses_delete_own" ON public.analyses;
CREATE POLICY "analyses_delete_own" ON public.analyses FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS analyses_user_day_idx ON public.analyses (user_id, day DESC);

CREATE TABLE IF NOT EXISTS public.analysis_shots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_id uuid NOT NULL REFERENCES public.analyses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  caption text NOT NULL DEFAULT '',
  image text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.analysis_shots TO authenticated;
GRANT ALL ON public.analysis_shots TO service_role;
ALTER TABLE public.analysis_shots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "analysis_shots_select_own" ON public.analysis_shots;
CREATE POLICY "analysis_shots_select_own" ON public.analysis_shots FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "analysis_shots_insert_own" ON public.analysis_shots;
CREATE POLICY "analysis_shots_insert_own" ON public.analysis_shots FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "analysis_shots_update_own" ON public.analysis_shots;
CREATE POLICY "analysis_shots_update_own" ON public.analysis_shots FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "analysis_shots_delete_own" ON public.analysis_shots;
CREATE POLICY "analysis_shots_delete_own" ON public.analysis_shots FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS analysis_shots_analysis_idx ON public.analysis_shots (analysis_id, position);

DROP TRIGGER IF EXISTS analyses_set_updated_at ON public.analyses;
CREATE TRIGGER analyses_set_updated_at BEFORE UPDATE ON public.analyses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
