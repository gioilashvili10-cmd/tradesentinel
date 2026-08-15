ALTER TABLE public.theme_preferences ALTER COLUMN app_gradient SET DEFAULT true;
UPDATE public.theme_preferences SET app_gradient = true WHERE app_gradient = false;