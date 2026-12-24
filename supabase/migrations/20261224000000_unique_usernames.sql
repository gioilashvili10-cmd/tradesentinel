-- One username = one person (and so one link: tradesentinel.co/@username).
-- Run this once in Supabase → SQL Editor, after 20261223000000_bio_pages.sql. Safe to run again.
--
-- "The same username" ignores capitals, spaces, invisible characters and look-alike letters, and a Georgian spelling
-- counts as its Latin one: "Giorgi B", "giorgib" and "გიორგი ბ" are one name, because they make one link.
-- Accounts that already share a name: the one with a published page (then the oldest) keeps it, the others get " 2", " 3"…

-- What two usernames are compared by.
CREATE OR REPLACE FUNCTION public.username_key(p text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  WITH a AS (
    SELECT lower(translate(normalize(p, NFKC),
      'ᲐᲑᲒᲓᲔᲕᲖᲗᲘᲙᲚᲛᲜᲝᲞᲟᲠᲡᲢᲣᲤᲥᲦᲧᲨᲩᲪᲫᲬᲭᲮᲯᲰ',
      'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ')) AS s
  ), b AS (
    SELECT translate(
      replace(replace(replace(replace(replace(replace(replace(replace(replace(s,
        'ჟ', 'zh'), 'ღ', 'gh'), 'შ', 'sh'), 'ჩ', 'ch'), 'ც', 'ts'), 'ძ', 'dz'), 'წ', 'ts'), 'ჭ', 'ch'), 'ხ', 'kh'),
      -- Georgian, then Cyrillic/Greek letters that look exactly like Latin ones
      'აბგდევზთიკლმნოპრსტუფქყჯჰаеорсхуіѕјкѵοαι',
      'abgdevztiklmnoprstupkqjhaeopcxyisjkvoai') AS s
    FROM a
  )
  SELECT nullif(coalesce(
    nullif(regexp_replace(s, '[^[:alnum:]_.-]', '', 'g'), ''),
    regexp_replace(s, '\s', '', 'g')  -- a name made only of symbols
  ), '') FROM b;
$$;

-- A tidy starting name for an account that has not chosen one.
CREATE OR REPLACE FUNCTION public.username_base(p_name text, p_email text)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$
  SELECT left(coalesce(
    nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), ''),
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'trader'), 40);
$$;

-- Nobody else has this name, and nobody else's page sits on the address it would make.
CREATE OR REPLACE FUNCTION public.username_free(p_name text, p_me uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE k text := public.username_key(p_name);
BEGIN
  IF k IS NULL THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE public.username_key(username) = k AND id IS DISTINCT FROM p_me) THEN
    RETURN false;
  END IF;
  IF to_regclass('public.bio_pages') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.bio_pages WHERE handle = k AND user_id IS DISTINCT FROM p_me) THEN RETURN false; END IF;
  END IF;
  RETURN true;
END;
$$;

-- 1) Sort out the accounts that exist today.
DROP TRIGGER IF EXISTS profiles_unique_username ON public.profiles;
DROP TRIGGER IF EXISTS profiles_move_page ON public.profiles;
DROP INDEX IF EXISTS public.profiles_username_key_uniq;

DO $$
DECLARE
  r         record;
  base      text;
  candidate text;
  n         int;
BEGIN
  CREATE TEMP TABLE _taken (key text PRIMARY KEY) ON COMMIT DROP;
  CREATE TEMP TABLE _published (id uuid PRIMARY KEY) ON COMMIT DROP;
  IF to_regclass('public.bio_pages') IS NOT NULL THEN
    EXECUTE 'INSERT INTO _published SELECT user_id FROM public.bio_pages WHERE published';
  END IF;
  FOR r IN
    SELECT p.id, p.username, p.full_name, p.email
    FROM public.profiles p
    ORDER BY (coalesce(btrim(p.username), '') = ''),  -- chosen names before automatic ones
             EXISTS (SELECT 1 FROM _published x WHERE x.id = p.id) DESC,
             p.created_at, p.id
  LOOP
    base := public.username_base(coalesce(nullif(btrim(r.username), ''), r.full_name), r.email);
    candidate := base;
    n := 1;
    WHILE public.username_key(candidate) IS NULL
       OR EXISTS (SELECT 1 FROM _taken WHERE key = public.username_key(candidate))
       OR (candidate IS DISTINCT FROM r.username AND EXISTS (
             SELECT 1 FROM public.profiles WHERE id <> r.id AND
               CASE WHEN n = 1 THEN username = candidate ELSE public.username_key(username) = public.username_key(candidate) END))
    LOOP
      n := n + 1;
      candidate := left(base, 34) || ' ' || n;
    END LOOP;
    INSERT INTO _taken VALUES (public.username_key(candidate));
    IF candidate IS DISTINCT FROM r.username THEN
      UPDATE public.profiles SET username = candidate WHERE id = r.id;
    END IF;
  END LOOP;
END $$;

-- 2) The database itself refuses a second copy, whatever the browser sends.
CREATE UNIQUE INDEX profiles_username_key_uniq ON public.profiles (public.username_key(username));

CREATE OR REPLACE FUNCTION public.enforce_unique_username()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  base      text;
  candidate text;
  n         int := 1;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.username IS NOT DISTINCT FROM OLD.username THEN RETURN NEW; END IF;
  ELSIF EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.id) THEN
    RETURN NEW; -- an "insert or update" of an existing row: the update is what gets checked
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('public.profiles.username'));
  candidate := btrim(regexp_replace(coalesce(NEW.username, ''), '\s+', ' ', 'g'));

  IF candidate <> '' THEN
    IF char_length(candidate) NOT BETWEEN 2 AND 40 THEN
      RAISE EXCEPTION 'Username must be 2–40 characters.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT public.username_free(candidate, NEW.id) THEN
      RAISE EXCEPTION 'This username is taken' USING ERRCODE = 'unique_violation';
    END IF;
    NEW.username := candidate;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN NEW.username := OLD.username; RETURN NEW; END IF; -- it cannot be emptied

  -- a new account (email or Google sign-up): its name, numbered if somebody already has it
  base := public.username_base(NEW.full_name, NEW.email);
  IF public.username_key(base) IS NULL THEN base := 'trader'; END IF;
  candidate := base;
  WHILE NOT public.username_free(candidate, NEW.id) LOOP
    n := n + 1;
    candidate := left(base, 34) || ' ' || n;
  END LOOP;
  NEW.username := candidate;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_unique_username
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_username();

-- Changing the username takes the page along to the new address at once.
CREATE OR REPLACE FUNCTION public.move_page_with_username()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE k text := public.username_key(NEW.username);
BEGIN
  IF NEW.username IS NOT DISTINCT FROM OLD.username OR to_regclass('public.bio_pages') IS NULL THEN RETURN NULL; END IF;
  -- too short, reserved or not writable in a link: the Links page picks a form for those
  IF k ~ '^[a-z0-9_.-]{3,30}$'
     AND k NOT IN ('realm','tradesentinel','sentinel','admin','administrator','support','official','help','staff','moderator','team','security','billing')
     AND NOT EXISTS (SELECT 1 FROM public.bio_pages WHERE handle = k AND user_id <> NEW.id) THEN
    UPDATE public.bio_pages SET handle = k WHERE user_id = NEW.id AND handle <> k;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER profiles_move_page
  AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.move_page_with_username();

-- 3) Nobody can put a page on another person's username either.
CREATE OR REPLACE FUNCTION public.protect_bio_handle()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.handle = OLD.handle THEN RETURN NEW; END IF;
  ELSIF EXISTS (SELECT 1 FROM public.bio_pages WHERE user_id = NEW.user_id AND handle = NEW.handle) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE public.username_key(username) = NEW.handle AND id <> NEW.user_id) THEN
    RAISE EXCEPTION 'That username is already taken' USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE r record; k text;
BEGIN
  IF to_regclass('public.bio_pages') IS NULL THEN RETURN; END IF;

  -- pages already sitting on someone else's username get a short tail
  UPDATE public.bio_pages b SET handle = left(b.handle, 25) || '-' || left(replace(b.user_id::text, '-', ''), 4)
  WHERE EXISTS (SELECT 1 FROM public.profiles p WHERE p.id <> b.user_id AND public.username_key(p.username) = b.handle);

  -- and every page moves to its owner's username where it can
  FOR r IN SELECT b.user_id, p.username FROM public.bio_pages b JOIN public.profiles p ON p.id = b.user_id LOOP
    k := public.username_key(r.username);
    IF k ~ '^[a-z0-9_.-]{3,30}$'
       AND k NOT IN ('realm','tradesentinel','sentinel','admin','administrator','support','official','help','staff','moderator','team','security','billing')
       AND NOT EXISTS (SELECT 1 FROM public.bio_pages WHERE handle = k AND user_id <> r.user_id) THEN
      UPDATE public.bio_pages SET handle = k WHERE user_id = r.user_id AND handle <> k;
    END IF;
  END LOOP;

  DROP TRIGGER IF EXISTS bio_pages_protect_handle ON public.bio_pages;
  CREATE TRIGGER bio_pages_protect_handle
    BEFORE INSERT OR UPDATE ON public.bio_pages
    FOR EACH ROW EXECUTE FUNCTION public.protect_bio_handle();
END $$;

CREATE OR REPLACE FUNCTION public.bio_handle_available(p_handle text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN NOT EXISTS (SELECT 1 FROM public.bio_pages WHERE handle = lower(p_handle) AND user_id IS DISTINCT FROM auth.uid())
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE public.username_key(username) = lower(p_handle) AND id IS DISTINCT FROM auth.uid());
END;
$$;

-- For the sign-up and settings forms: "is this name free?"
CREATE OR REPLACE FUNCTION public.username_available(p_username text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT public.username_free(p_username, auth.uid()); $$;

REVOKE ALL ON FUNCTION public.username_free(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.username_available(text), public.bio_handle_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.username_available(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bio_handle_available(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
