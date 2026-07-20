CREATE TABLE IF NOT EXISTS public.theme_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  ui_accent text NOT NULL DEFAULT '#7ff2ff',
  metric_accent text NOT NULL DEFAULT '#7ff2ff',
  neg_color text NOT NULL DEFAULT '#ff4d6d',
  text_color text NOT NULL DEFAULT '#f5f7fa',
  bg_color text NOT NULL DEFAULT '#08090b',
  neon_glow boolean NOT NULL DEFAULT true,
  show_grid boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT theme_preferences_ui_accent_hex CHECK (ui_accent ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT theme_preferences_metric_accent_hex CHECK (metric_accent ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT theme_preferences_neg_color_hex CHECK (neg_color ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT theme_preferences_text_color_hex CHECK (text_color ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT theme_preferences_bg_color_hex CHECK (bg_color ~ '^#[0-9A-Fa-f]{6}$')
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.theme_preferences TO authenticated;
GRANT ALL ON public.theme_preferences TO service_role;

ALTER TABLE public.theme_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "theme_preferences_select_own" ON public.theme_preferences;
CREATE POLICY "theme_preferences_select_own"
ON public.theme_preferences
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "theme_preferences_insert_own" ON public.theme_preferences;
CREATE POLICY "theme_preferences_insert_own"
ON public.theme_preferences
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "theme_preferences_update_own" ON public.theme_preferences;
CREATE POLICY "theme_preferences_update_own"
ON public.theme_preferences
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "theme_preferences_delete_own" ON public.theme_preferences;
CREATE POLICY "theme_preferences_delete_own"
ON public.theme_preferences
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS theme_preferences_set_updated_at ON public.theme_preferences;
CREATE TRIGGER theme_preferences_set_updated_at
BEFORE UPDATE ON public.theme_preferences
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();