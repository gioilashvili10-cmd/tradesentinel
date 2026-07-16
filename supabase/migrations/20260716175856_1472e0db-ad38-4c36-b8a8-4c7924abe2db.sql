
-- ACCOUNTS
CREATE TABLE public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  balance numeric NOT NULL DEFAULT 0,
  type text NOT NULL DEFAULT 'Demo',
  status text,
  icon text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX accounts_user_id_idx ON public.accounts(user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT ALL ON public.accounts TO service_role;

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY accounts_select_own ON public.accounts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY accounts_insert_own ON public.accounts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY accounts_update_own ON public.accounts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY accounts_delete_own ON public.accounts FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER accounts_set_updated_at BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- TRADES
CREATE TABLE public.trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  ticker text NOT NULL,
  direction text NOT NULL,
  status text NOT NULL,
  session text,
  datetime timestamptz NOT NULL DEFAULT now(),
  entry_time timestamptz,
  exit_time timestamptz,
  quantity numeric,
  risked numeric NOT NULL DEFAULT 0,
  returned numeric NOT NULL DEFAULT 0,
  rr numeric,
  emotion text,
  psych_tags text[],
  confluences text[],
  notes text,
  chart_url text,
  chart_image text,
  narrative_correct boolean,
  copy_of uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trades_user_id_idx ON public.trades(user_id);
CREATE INDEX trades_account_id_idx ON public.trades(account_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trades TO authenticated;
GRANT ALL ON public.trades TO service_role;

ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;

CREATE POLICY trades_select_own ON public.trades FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY trades_insert_own ON public.trades FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY trades_update_own ON public.trades FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY trades_delete_own ON public.trades FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER trades_set_updated_at BEFORE UPDATE ON public.trades
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
