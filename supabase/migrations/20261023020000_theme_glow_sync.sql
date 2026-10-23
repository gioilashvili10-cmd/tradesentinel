-- Sync the Glow Intensity slider across devices.
ALTER TABLE public.theme_preferences ADD COLUMN IF NOT EXISTS glow_intensity smallint NOT NULL DEFAULT 55;
DO $$ BEGIN
  ALTER TABLE public.theme_preferences ADD CONSTRAINT theme_preferences_glow_range CHECK (glow_intensity BETWEEN 0 AND 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Live updates between devices.
ALTER TABLE public.theme_preferences REPLICA IDENTITY FULL;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.theme_preferences;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
