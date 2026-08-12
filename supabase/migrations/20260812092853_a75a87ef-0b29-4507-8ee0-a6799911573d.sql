CREATE TABLE public.strategies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  icon text,
  ticker text,
  direction text CHECK (direction IN ('Long', 'Short')),
  session text CHECK (session IN ('London', 'New York', 'Asian', 'Overlap')),
  default_risk numeric NOT NULL DEFAULT 0,
  default_rr numeric NOT NULL DEFAULT 0,
  confluences text[],
  tags text[],
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.strategies TO authenticated;
GRANT ALL ON public.strategies TO service_role;

ALTER TABLE public.strategies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "strategies_select_own" ON public.strategies FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "strategies_insert_own" ON public.strategies FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "strategies_update_own" ON public.strategies FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "strategies_delete_own" ON public.strategies FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX strategies_user_id_active_idx ON public.strategies (user_id, active DESC, created_at DESC);

CREATE TRIGGER strategies_set_updated_at BEFORE UPDATE ON public.strategies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.trades ADD COLUMN IF NOT EXISTS strategy_id uuid REFERENCES public.strategies(id) ON DELETE SET NULL;
