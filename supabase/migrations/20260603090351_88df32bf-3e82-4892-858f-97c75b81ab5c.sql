DO $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT id INTO v_uid FROM auth.users WHERE lower(email) = 'gioilashvili15@gmail.com' LIMIT 1;
  IF v_uid IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_uid, 'admin'::public.app_role)
    ON CONFLICT (user_id, role) DO NOTHING;

    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_uid, 'gioilashvili15@gmail.com', 'Giorgi Ilashvili')
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;