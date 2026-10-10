-- ==========================================================
-- Saree Catalogue Generator - Shared Library RLS Migration
-- Run this in your Supabase SQL Editor if you wish to allow
-- both user-scoped folders ({user_id}/images/...) and the shared folder (shared/images/...)
--
-- PRESERVES ALL EXISTING DATA. DO NOT DROP TABLES.
-- ==========================================================

-- 1. Ensure public.images table policies allow authenticated shared access
DO $$
BEGIN
    -- Drop older narrow policies if present
    DROP POLICY IF EXISTS "Users can select own images" ON public.images;
    DROP POLICY IF EXISTS "Users can insert own images" ON public.images;
    DROP POLICY IF EXISTS "Users can update own images" ON public.images;
    DROP POLICY IF EXISTS "Users can delete own images" ON public.images;
    DROP POLICY IF EXISTS "Authenticated users can select shared images" ON public.images;
    DROP POLICY IF EXISTS "Authenticated users can insert shared images" ON public.images;
    DROP POLICY IF EXISTS "Authenticated users can update shared images" ON public.images;
    DROP POLICY IF EXISTS "Authenticated users can delete shared images" ON public.images;
END $$;

-- Enable RLS
ALTER TABLE public.images ENABLE ROW LEVEL SECURITY;

-- Allow all authenticated users to browse the global shared image library
CREATE POLICY "Authenticated users can select shared images"
    ON public.images FOR SELECT
    TO authenticated
    USING (true);

-- Allow authenticated users to add images to the shared library
CREATE POLICY "Authenticated users can insert shared images"
    ON public.images FOR INSERT
    TO authenticated
    WITH CHECK (auth.role() = 'authenticated');

-- Allow authenticated users to update or replace saree images
CREATE POLICY "Authenticated users can update shared images"
    ON public.images FOR UPDATE
    TO authenticated
    USING (auth.role() = 'authenticated')
    WITH CHECK (auth.role() = 'authenticated');

-- Allow authenticated users to delete/cleanup images
CREATE POLICY "Authenticated users can delete shared images"
    ON public.images FOR DELETE
    TO authenticated
    USING (auth.role() = 'authenticated');


-- 2. Storage Policies for bucket 'saree'
DO $$
BEGIN
    DROP POLICY IF EXISTS "Authenticated users can select saree images" ON storage.objects;
    DROP POLICY IF EXISTS "Users can select own saree images" ON storage.objects;
    DROP POLICY IF EXISTS "Authenticated users can select all saree photos" ON storage.objects;
    DROP POLICY IF EXISTS "Users can upload own saree images" ON storage.objects;
    DROP POLICY IF EXISTS "Authenticated users can upload saree photos" ON storage.objects;
    DROP POLICY IF EXISTS "Users can update own saree images" ON storage.objects;
    DROP POLICY IF EXISTS "Authenticated users can update saree photos" ON storage.objects;
    DROP POLICY IF EXISTS "Users can delete own saree images" ON storage.objects;
    DROP POLICY IF EXISTS "Authenticated users can delete saree photos" ON storage.objects;
END $$;

-- Allow all authenticated users to read saree photos
CREATE POLICY "Authenticated users can select all saree photos"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'saree'
    );

-- Allow authenticated users to upload photos under their own user ID folder OR the shared folder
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

-- Allow updates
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

-- Allow deletes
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
