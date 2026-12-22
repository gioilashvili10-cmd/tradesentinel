-- Links pages (link-in-bio): tradesentinel.co/@handle
-- Run this once in Supabase → SQL Editor. Safe to run again.

CREATE TABLE IF NOT EXISTS public.bio_pages (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  handle     text NOT NULL,
  published  boolean NOT NULL DEFAULT false,
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  views      bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bio_pages_handle_key UNIQUE (handle),
  CONSTRAINT bio_pages_handle_format CHECK (handle ~ '^[a-z0-9_.-]{3,30}$'),
  CONSTRAINT bio_pages_handle_reserved CHECK (handle NOT IN
    ('realm','tradesentinel','sentinel','admin','administrator','support','official','help','staff','moderator','team','security','billing')),
  CONSTRAINT bio_pages_data_size CHECK (pg_column_size(data) < 65536)
);

-- People write their own row; the view counter is only ever changed by bump_bio_view().
REVOKE ALL ON public.bio_pages FROM anon, authenticated;
GRANT SELECT, DELETE ON public.bio_pages TO authenticated;
GRANT INSERT (user_id, handle, published, data) ON public.bio_pages TO authenticated;
GRANT UPDATE (handle, published, data) ON public.bio_pages TO authenticated;
GRANT ALL ON public.bio_pages TO service_role;

ALTER TABLE public.bio_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bio_pages_select_own ON public.bio_pages;
CREATE POLICY bio_pages_select_own ON public.bio_pages FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS bio_pages_insert_own ON public.bio_pages;
CREATE POLICY bio_pages_insert_own ON public.bio_pages FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS bio_pages_update_own ON public.bio_pages;
CREATE POLICY bio_pages_update_own ON public.bio_pages FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS bio_pages_delete_own ON public.bio_pages;
CREATE POLICY bio_pages_delete_own ON public.bio_pages FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- What a visitor may see: a published page (or your own draft), plus only the trading numbers
-- the owner switched on in a stats widget. The chart is sent as a shape (0..1), never as amounts.
CREATE OR REPLACE FUNCTION public.get_bio_page(p_handle text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  r       public.bio_pages%ROWTYPE;
  v_tz    text;
  v_all   jsonb;
  v_shown jsonb := '[]'::jsonb;
  v_stats jsonb := '{}'::jsonb;
  v_one   jsonb;
  b       jsonb;
BEGIN
  SELECT * INTO r FROM public.bio_pages WHERE handle = lower(p_handle) AND (published OR user_id = auth.uid());
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_tz := r.data->>'tz';
  IF v_tz IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_tz) THEN v_tz := 'UTC'; END IF;

  v_all := CASE WHEN jsonb_typeof(r.data->'blocks') = 'array' THEN r.data->'blocks' ELSE '[]'::jsonb END;

  FOR b IN SELECT value FROM jsonb_array_elements(v_all) LIMIT 40 LOOP
    CONTINUE WHEN b->>'hidden' = 'true';
    v_shown := v_shown || jsonb_build_array(b);
    CONTINUE WHEN (b->>'type') IS DISTINCT FROM 'stats' OR (b->>'id') IS NULL;

    WITH s AS (
      SELECT t.id, t.status, t.returned, t.datetime
      FROM public.trades t
      WHERE t.user_id = r.user_id
        AND CASE WHEN b->>'accountId' IS NULL THEN t.copy_of IS NULL ELSE t.account_id::text = b->>'accountId' END
    ),
    c AS (
      SELECT row_number() OVER (ORDER BY datetime, id) AS n, sum(returned) OVER (ORDER BY datetime, id) AS total FROM s
    ),
    w AS (
      SELECT n, total FROM c WHERE n > (SELECT count(*) FROM s) - 30
    ),
    mm AS (SELECT min(total) AS lo, max(total) AS hi FROM w)
    SELECT jsonb_build_object(
      'trades', (SELECT count(*) FROM s),
      'winRate', CASE WHEN b->>'winRate' = 'true' THEN (
        SELECT round(100.0 * count(*) FILTER (WHERE status = 'Win') / NULLIF(count(*) FILTER (WHERE status IN ('Win','Loss')), 0), 1) FROM s) END,
      'today', CASE WHEN b->>'today' = 'true' THEN (
        SELECT COALESCE(sum(returned), 0) FROM s WHERE (datetime AT TIME ZONE v_tz)::date = (now() AT TIME ZONE v_tz)::date) END,
      'curve', CASE WHEN b->>'chart' = 'true' THEN (
        SELECT jsonb_agg(round(COALESCE((w.total - mm.lo) / NULLIF(mm.hi - mm.lo, 0), 0.5), 3) ORDER BY w.n) FROM w, mm) END
    ) INTO v_one;

    v_stats := v_stats || jsonb_build_object(b->>'id', v_one);
  END LOOP;

  RETURN jsonb_build_object(
    'handle', r.handle,
    'published', r.published,
    'views', r.views,
    'data', jsonb_set(r.data, '{blocks}', v_shown, true),
    'stats', v_stats
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.bump_bio_view(p_handle text)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
  UPDATE public.bio_pages SET views = views + 1
  WHERE handle = lower(p_handle) AND published AND user_id IS DISTINCT FROM auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.bio_handle_available(p_handle text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.bio_pages WHERE handle = lower(p_handle) AND user_id IS DISTINCT FROM auth.uid());
$$;

REVOKE ALL ON FUNCTION public.get_bio_page(text), public.bump_bio_view(text), public.bio_handle_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_bio_page(text), public.bump_bio_view(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bio_handle_available(text) TO authenticated;

-- Photos, background videos and music for the pages. Publicly readable; each person writes only into their own folder.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('bio-media', 'bio-media', true, 20971520,
  ARRAY['image/webp','image/jpeg','image/png','image/gif','video/mp4','video/webm','audio/mpeg','audio/mp4','audio/ogg','audio/wav'])
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS bio_media_read_own ON storage.objects;
CREATE POLICY bio_media_read_own ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'bio-media' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS bio_media_insert_own ON storage.objects;
CREATE POLICY bio_media_insert_own ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bio-media' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS bio_media_update_own ON storage.objects;
CREATE POLICY bio_media_update_own ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'bio-media' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS bio_media_delete_own ON storage.objects;
CREATE POLICY bio_media_delete_own ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bio-media' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

NOTIFY pgrst, 'reload schema';
