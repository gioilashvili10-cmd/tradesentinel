
-- 1) Remove hardcoded admin email from handle_new_user trigger.
-- All new users get the 'user' role; admin grants are performed out-of-band
-- via the adminSetRole server function (auth + assertAdmin protected).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user'::public.app_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 2) Restrict avatars bucket reads to the owner's own folder.
-- Files must be stored under a path prefixed by the user's uid, e.g. "<uid>/avatar.png".
DROP POLICY IF EXISTS "avatars_read_all_authenticated" ON storage.objects;

CREATE POLICY "avatars_read_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (auth.uid())::text
  );
