-- Trade photos move out of the database (base64 text) into Storage.
-- 1) a private bucket, where each person can only touch files under their own user id,
-- 2) a backup table the one-time mover writes the OLD base64 into (nothing is deleted until the owner confirms).

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('trade-images', 'trade-images', false, 3145728, ARRAY['image/webp', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "trade_images_select_own" ON storage.objects;
CREATE POLICY "trade_images_select_own" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'trade-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "trade_images_insert_own" ON storage.objects;
CREATE POLICY "trade_images_insert_own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'trade-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "trade_images_delete_own" ON storage.objects;
CREATE POLICY "trade_images_delete_own" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'trade-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE TABLE IF NOT EXISTS public.photo_migration_backup (
  id bigserial PRIMARY KEY,
  tbl text NOT NULL,
  row_id text NOT NULL,
  column_name text NOT NULL,
  old_value jsonb NOT NULL,
  migrated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tbl, row_id, column_name)
);
ALTER TABLE public.photo_migration_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.photo_migration_backup FROM anon, authenticated;
GRANT ALL ON public.photo_migration_backup TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.photo_migration_backup_id_seq TO service_role;
