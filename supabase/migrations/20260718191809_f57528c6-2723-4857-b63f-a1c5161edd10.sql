ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pro_access_until timestamptz;
CREATE INDEX IF NOT EXISTS idx_profiles_pro_access_until ON public.profiles(pro_access_until);