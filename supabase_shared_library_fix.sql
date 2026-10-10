-- ==========================================================
-- Saree Catalogue Generator - Shared Image Library RLS Fix
-- Run this in Supabase Project -> SQL Editor
-- (Dashboard: https://supabase.com/dashboard/project/mctqcsakpvyssjsykhdo/sql/new)
--
-- PRESERVES ALL DATA. DOES NOT DROP ANY TABLES.
-- ==========================================================

-- 1. Update public.images table policies for global shared access
ALTER TABLE public.images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can select shared images" ON public.images;
CREATE POLICY "Authenticated users can select shared images"
    ON public.images FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Users can insert own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can insert shared images" ON public.images;
CREATE POLICY "Authenticated users can insert shared images"
    ON public.images FOR INSERT
    TO authenticated
    WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Users can update own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can update shared images" ON public.images;
CREATE POLICY "Authenticated users can update shared images"
    ON public.images FOR UPDATE
    TO authenticated
    USING (auth.role() = 'authenticated')
    WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Users can delete own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can delete shared images" ON public.images;
CREATE POLICY "Authenticated users can delete shared images"
    ON public.images FOR DELETE
    TO authenticated
    USING (auth.role() = 'authenticated');

-- 2. Update Storage RLS policies for bucket 'saree'
-- Allow all authenticated users to view/download any photo in the library
DROP POLICY IF EXISTS "Users can select own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can select saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can select all saree photos" ON storage.objects;
CREATE POLICY "Authenticated users can select all saree photos"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (bucket_id = 'saree');

-- Allow authenticated users to upload saree photos
DROP POLICY IF EXISTS "Users can upload own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload saree photos" ON storage.objects;
CREATE POLICY "Authenticated users can upload saree photos"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'saree'
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR (storage.foldername(name))[1] = 'shared'
        )
    );

-- Allow authenticated users to update saree photos
DROP POLICY IF EXISTS "Users can update own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update saree photos" ON storage.objects;
CREATE POLICY "Authenticated users can update saree photos"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'saree'
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR (storage.foldername(name))[1] = 'shared'
        )
    );

-- Allow authenticated users to delete saree photos
DROP POLICY IF EXISTS "Users can delete own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete saree photos" ON storage.objects;
CREATE POLICY "Authenticated users can delete saree photos"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'saree'
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR (storage.foldername(name))[1] = 'shared'
        )
    );
