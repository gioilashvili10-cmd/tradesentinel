-- Saved colour themes: one row per saved theme, private to its owner. Safe to run repeatedly.
CREATE TABLE IF NOT EXISTS public.theme_presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  prefs jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS theme_presets_user_idx ON public.theme_presets (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.theme_presets TO authenticated;
GRANT ALL ON public.theme_presets TO service_role;
ALTER TABLE public.theme_presets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS theme_presets_select_own ON public.theme_presets;
DROP POLICY IF EXISTS theme_presets_insert_own ON public.theme_presets;
DROP POLICY IF EXISTS theme_presets_update_own ON public.theme_presets;
DROP POLICY IF EXISTS theme_presets_delete_own ON public.theme_presets;
CREATE POLICY theme_presets_select_own ON public.theme_presets FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY theme_presets_insert_own ON public.theme_presets FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY theme_presets_update_own ON public.theme_presets FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY theme_presets_delete_own ON public.theme_presets FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
