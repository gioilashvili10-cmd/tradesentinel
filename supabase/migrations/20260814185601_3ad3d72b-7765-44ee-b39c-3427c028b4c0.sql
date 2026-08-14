ALTER TABLE public.theme_preferences
  ADD COLUMN IF NOT EXISTS bg_ascent text NOT NULL DEFAULT '#141821',
  ADD COLUMN IF NOT EXISTS bg_descent text NOT NULL DEFAULT '#000000',
  ADD COLUMN IF NOT EXISTS app_gradient boolean NOT NULL DEFAULT false;