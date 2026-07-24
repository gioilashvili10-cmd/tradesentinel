ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS has_used_trial boolean NOT NULL DEFAULT false;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS next_billed_at timestamptz;

UPDATE public.profiles p
SET has_used_trial = true,
    updated_at = now()
WHERE EXISTS (
  SELECT 1
  FROM public.subscriptions s
  WHERE s.user_id = p.id
    AND s.status IN ('trialing', 'active', 'past_due', 'canceled')
);

UPDATE public.subscriptions
SET next_billed_at = current_period_end,
    updated_at = now()
WHERE next_billed_at IS NULL
  AND current_period_end IS NOT NULL;

CREATE OR REPLACE FUNCTION public.has_active_subscription(
  user_uuid uuid,
  check_env text DEFAULT 'live'
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.subscriptions
    WHERE user_id = user_uuid
      AND environment = check_env
      AND (
        (status IN ('active', 'trialing', 'past_due') AND (COALESCE(next_billed_at, current_period_end) IS NULL OR COALESCE(next_billed_at, current_period_end) > now()))
        OR (status = 'canceled' AND COALESCE(next_billed_at, current_period_end) > now())
      )
  );
$$;