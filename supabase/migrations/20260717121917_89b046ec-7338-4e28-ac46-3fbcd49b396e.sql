
-- Add subscription tier to profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS subscription_tier text NOT NULL DEFAULT 'free';

-- Whitelist table for pre-approved lifetime Pro emails
CREATE TABLE IF NOT EXISTS public.whitelist_allowed_pro (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.whitelist_allowed_pro TO authenticated;
GRANT ALL ON public.whitelist_allowed_pro TO service_role;

ALTER TABLE public.whitelist_allowed_pro ENABLE ROW LEVEL SECURITY;

CREATE POLICY whitelist_admin_select ON public.whitelist_allowed_pro
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY whitelist_admin_insert ON public.whitelist_allowed_pro
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY whitelist_admin_update ON public.whitelist_allowed_pro
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY whitelist_admin_delete ON public.whitelist_allowed_pro
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Update handle_new_user to auto-grant lifetime_pro when email is whitelisted
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  is_whitelisted boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.whitelist_allowed_pro WHERE lower(email) = lower(NEW.email)
  ) INTO is_whitelisted;

  INSERT INTO public.profiles (id, email, full_name, avatar_url, subscription_tier)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data ->> 'avatar_url',
    CASE WHEN is_whitelisted THEN 'lifetime_pro' ELSE 'free' END
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user'::public.app_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  IF is_whitelisted THEN
    UPDATE public.whitelist_allowed_pro
      SET redeemed_at = now(), updated_at = now()
      WHERE lower(email) = lower(NEW.email) AND redeemed_at IS NULL;
  END IF;

  RETURN NEW;
END;
$function$;

-- Admin RPC: grant lifetime pro by email (updates existing profile or adds to whitelist)
CREATE OR REPLACE FUNCTION public.admin_grant_lifetime_pro(_email text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  target_user_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Forbidden: admin role required';
  END IF;

  SELECT id INTO target_user_id FROM public.profiles WHERE lower(email) = lower(_email) LIMIT 1;

  IF target_user_id IS NOT NULL THEN
    UPDATE public.profiles SET subscription_tier = 'lifetime_pro', updated_at = now()
      WHERE id = target_user_id;
    RETURN jsonb_build_object('status', 'granted', 'user_id', target_user_id, 'email', _email);
  ELSE
    INSERT INTO public.whitelist_allowed_pro (email, granted_by)
      VALUES (lower(_email), auth.uid())
      ON CONFLICT (email) DO UPDATE SET granted_by = EXCLUDED.granted_by, updated_at = now();
    RETURN jsonb_build_object('status', 'whitelisted', 'email', _email);
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_grant_lifetime_pro(text) TO authenticated;

CREATE TRIGGER whitelist_updated_at BEFORE UPDATE ON public.whitelist_allowed_pro
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
