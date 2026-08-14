ALTER TABLE public.trades DROP CONSTRAINT IF EXISTS trades_strategy_id_fkey;
ALTER TABLE public.trades DROP COLUMN IF EXISTS strategy_id;

DROP INDEX IF EXISTS public.strategies_user_id_active_idx;
DROP TRIGGER IF EXISTS strategies_set_updated_at ON public.strategies;
DROP POLICY IF EXISTS strategies_select_own ON public.strategies;
DROP POLICY IF EXISTS strategies_insert_own ON public.strategies;
DROP POLICY IF EXISTS strategies_update_own ON public.strategies;
DROP POLICY IF EXISTS strategies_delete_own ON public.strategies;

DROP TABLE IF EXISTS public.strategies;