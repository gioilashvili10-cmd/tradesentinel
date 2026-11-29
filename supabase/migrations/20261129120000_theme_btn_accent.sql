-- Appearance: colour of the primary call-to-action buttons (the one "loud" colour of the palette).
-- Additive only: existing rows keep working and get the default green.
ALTER TABLE public.theme_preferences
  ADD COLUMN IF NOT EXISTS btn_accent text NOT NULL DEFAULT '#2fc25c';

ALTER TABLE public.theme_preferences
  DROP CONSTRAINT IF EXISTS theme_preferences_btn_accent_hex;
ALTER TABLE public.theme_preferences
  ADD CONSTRAINT theme_preferences_btn_accent_hex CHECK (btn_accent ~ '^#[0-9A-Fa-f]{6}$');
