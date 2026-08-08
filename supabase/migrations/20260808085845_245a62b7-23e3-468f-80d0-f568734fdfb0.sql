CREATE TABLE public.trading_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_type text NOT NULL CHECK (goal_type IN ('PnL Target', 'Win Rate', 'Trade Count', 'Profitable Days', 'Risk/Reward', 'Max Drawdown', 'Custom')),
  title text NOT NULL,
  target numeric NOT NULL DEFAULT 0,
  icon text,
  auto_track boolean NOT NULL DEFAULT true,
  description text,
  timeframe text NOT NULL DEFAULT 'Monthly' CHECK (timeframe IN ('Daily', 'Weekly', 'Monthly', 'All-Time')),
  category text,
  manual_progress numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trading_goals TO authenticated;
GRANT ALL ON public.trading_goals TO service_role;
ALTER TABLE public.trading_goals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "trading_goals_select_own" ON public.trading_goals FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "trading_goals_insert_own" ON public.trading_goals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "trading_goals_update_own" ON public.trading_goals FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "trading_goals_delete_own" ON public.trading_goals FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX trading_goals_user_id_created_at_idx ON public.trading_goals (user_id, created_at DESC);
CREATE TRIGGER trading_goals_set_updated_at BEFORE UPDATE ON public.trading_goals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();