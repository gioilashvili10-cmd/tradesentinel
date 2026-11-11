-- Per-user key/value store that mirrors the settings and small work data the app keeps in the browser
-- (backtest chart style, templates, saved replay sessions, news filters ...) so they follow the account to every device.
CREATE TABLE IF NOT EXISTS public.user_kv (
  user_id uuid NOT NULL,
  key text NOT NULL,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_kv TO authenticated;
GRANT ALL ON public.user_kv TO service_role;
ALTER TABLE public.user_kv ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_kv_select_own ON public.user_kv;
DROP POLICY IF EXISTS user_kv_insert_own ON public.user_kv;
DROP POLICY IF EXISTS user_kv_update_own ON public.user_kv;
DROP POLICY IF EXISTS user_kv_delete_own ON public.user_kv;
CREATE POLICY user_kv_select_own ON public.user_kv FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY user_kv_insert_own ON public.user_kv FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY user_kv_update_own ON public.user_kv FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY user_kv_delete_own ON public.user_kv FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
