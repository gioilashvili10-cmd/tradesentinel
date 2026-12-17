-- Admin-only market-data library: the 1-minute parquet files (es/nq/gc_1min_YYYY.parquet) the backtest reads.
-- Purely additive: one new private bucket and four policies. No existing table, row or file is touched.

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('market-data', 'market-data', false, 52428800)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit;

DROP POLICY IF EXISTS "market_data_admin_select" ON storage.objects;
CREATE POLICY "market_data_admin_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'market-data' AND public.has_role((SELECT auth.uid()), 'admin'));

DROP POLICY IF EXISTS "market_data_admin_insert" ON storage.objects;
CREATE POLICY "market_data_admin_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'market-data' AND public.has_role((SELECT auth.uid()), 'admin'));

DROP POLICY IF EXISTS "market_data_admin_update" ON storage.objects;
CREATE POLICY "market_data_admin_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'market-data' AND public.has_role((SELECT auth.uid()), 'admin'))
  WITH CHECK (bucket_id = 'market-data' AND public.has_role((SELECT auth.uid()), 'admin'));

DROP POLICY IF EXISTS "market_data_admin_delete" ON storage.objects;
CREATE POLICY "market_data_admin_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'market-data' AND public.has_role((SELECT auth.uid()), 'admin'));
