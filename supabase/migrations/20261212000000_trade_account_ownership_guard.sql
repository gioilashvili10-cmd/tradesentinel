-- A trade and its optional account must always belong to the same user.
-- RLS already protects each row independently; this closes the cross-row
-- ownership gap for direct API writes and service-role code alike.
CREATE OR REPLACE FUNCTION public.validate_trade_account_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.account_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.accounts AS a
    WHERE a.id = NEW.account_id
      AND a.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Trade account must belong to the same user.'
      USING ERRCODE = '23503';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trades_validate_account_owner ON public.trades;
CREATE TRIGGER trades_validate_account_owner
  BEFORE INSERT OR UPDATE OF account_id, user_id ON public.trades
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_trade_account_ownership();
