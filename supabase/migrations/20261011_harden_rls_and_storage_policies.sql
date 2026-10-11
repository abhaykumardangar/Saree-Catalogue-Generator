-- ==============================================================================
-- Migration: 20261011_harden_rls_and_storage_policies.sql
-- Description: Hardens RLS on public.images, public.extracted_rows,
--              public.catalogues, public.sheet_mappings, and storage.objects.
-- Target Rules:
-- 1. Shared library: all authenticated users can SELECT images and shared files.
-- 2. INSERT into images requires owner_id = auth.uid().
-- 3. Only the original uploader (owner_id = auth.uid() / owner = auth.uid())
--    can UPDATE or DELETE their own images and storage files. No user can delete
--    or overwrite another user's saree photos.
-- 4. extracted_rows, sheet_mappings, catalogues and private files: strictly private
--    to the owner.
-- DO NOT RUN AUTOMATICALLY: Review and apply manually in Supabase SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Table: public.images
-- ------------------------------------------------------------------------------
ALTER TABLE public.images ENABLE ROW LEVEL SECURITY;

-- Drop all existing policies on public.images
DROP POLICY IF EXISTS "Users can select own images" ON public.images;
DROP POLICY IF EXISTS "Users can insert own images" ON public.images;
DROP POLICY IF EXISTS "Users can update own images" ON public.images;
DROP POLICY IF EXISTS "Users can delete own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can select shared images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can insert shared images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can update shared images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can delete shared images" ON public.images;

-- 1.1 All authenticated users can browse the global shared photo library
CREATE POLICY "Authenticated users can select shared images"
    ON public.images FOR SELECT
    TO authenticated
    USING (true);

-- 1.2 Authenticated users can insert their own images
CREATE POLICY "Users can insert own images"
    ON public.images FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = owner_id);

-- 1.3 Only the original uploader can UPDATE their own images
CREATE POLICY "Users can update own images"
    ON public.images FOR UPDATE
    TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

-- 1.4 Only the original uploader can DELETE their own images
CREATE POLICY "Users can delete own images"
    ON public.images FOR DELETE
    TO authenticated
    USING (auth.uid() = owner_id);


-- ------------------------------------------------------------------------------
-- 2. Table: public.extracted_rows (Strictly Private to Owner)
-- ------------------------------------------------------------------------------
ALTER TABLE public.extracted_rows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own extracted rows" ON public.extracted_rows;
DROP POLICY IF EXISTS "Users can insert own extracted rows" ON public.extracted_rows;
DROP POLICY IF EXISTS "Users can update own extracted rows" ON public.extracted_rows;
DROP POLICY IF EXISTS "Users can delete own extracted rows" ON public.extracted_rows;

CREATE POLICY "Users can select own extracted rows"
    ON public.extracted_rows FOR SELECT
    TO authenticated
    USING (auth.uid() = owner_id);

CREATE POLICY "Users can insert own extracted rows"
    ON public.extracted_rows FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update own extracted rows"
    ON public.extracted_rows FOR UPDATE
    TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can delete own extracted rows"
    ON public.extracted_rows FOR DELETE
    TO authenticated
    USING (auth.uid() = owner_id);


-- ------------------------------------------------------------------------------
-- 3. Table: public.catalogues (Strictly Private to Owner)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catalogues (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    serial text NOT NULL,
    storage_path text NOT NULL,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.catalogues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own catalogues" ON public.catalogues;
DROP POLICY IF EXISTS "Users can insert own catalogues" ON public.catalogues;
DROP POLICY IF EXISTS "Users can update own catalogues" ON public.catalogues;
DROP POLICY IF EXISTS "Users can delete own catalogues" ON public.catalogues;

CREATE POLICY "Users can select own catalogues"
    ON public.catalogues FOR SELECT
    TO authenticated
    USING (auth.uid() = owner_id);

CREATE POLICY "Users can insert own catalogues"
    ON public.catalogues FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update own catalogues"
    ON public.catalogues FOR UPDATE
    TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can delete own catalogues"
    ON public.catalogues FOR DELETE
    TO authenticated
    USING (auth.uid() = owner_id);


-- ------------------------------------------------------------------------------
-- 4. Table: public.sheet_mappings (Strictly Private to Owner)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sheet_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    sheet_name text NOT NULL,
    mapping jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.sheet_mappings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own sheet mappings" ON public.sheet_mappings;
DROP POLICY IF EXISTS "Users can insert own sheet mappings" ON public.sheet_mappings;
DROP POLICY IF EXISTS "Users can update own sheet mappings" ON public.sheet_mappings;
DROP POLICY IF EXISTS "Users can delete own sheet mappings" ON public.sheet_mappings;

CREATE POLICY "Users can select own sheet mappings"
    ON public.sheet_mappings FOR SELECT
    TO authenticated
    USING (auth.uid() = owner_id);

CREATE POLICY "Users can insert own sheet mappings"
    ON public.sheet_mappings FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update own sheet mappings"
    ON public.sheet_mappings FOR UPDATE
    TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can delete own sheet mappings"
    ON public.sheet_mappings FOR DELETE
    TO authenticated
    USING (auth.uid() = owner_id);


-- ------------------------------------------------------------------------------
-- 5. Storage Policies on Bucket "saree"
-- ------------------------------------------------------------------------------
-- Drop older storage policies on bucket 'saree'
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
    DROP POLICY IF EXISTS "Authenticated users can select shared photos and own files" ON storage.objects;
    DROP POLICY IF EXISTS "Users can only update their own storage files" ON storage.objects;
    DROP POLICY IF EXISTS "Users can only delete their own storage files" ON storage.objects;
END $$;

-- 5.1 SELECT: Authenticated users can view shared photos/thumbs AND their own private catalogues/files
CREATE POLICY "Authenticated users can select shared photos and own files"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'saree'
        AND (
            (storage.foldername(name))[1] = 'shared'
            OR auth.uid()::text = (storage.foldername(name))[1]
            OR auth.uid() = owner
        )
    );

-- 5.2 INSERT: Authenticated users can upload to shared photos OR their own private folder
CREATE POLICY "Authenticated users can upload saree photos"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'saree'
        AND (
            (storage.foldername(name))[1] = 'shared'
            OR auth.uid()::text = (storage.foldername(name))[1]
        )
    );

-- 5.3 UPDATE: ONLY the uploader can update or replace their own files
CREATE POLICY "Users can only update their own storage files"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'saree'
        AND auth.uid() = owner
    )
    WITH CHECK (
        bucket_id = 'saree'
        AND auth.uid() = owner
    );

-- 5.4 DELETE: ONLY the uploader can delete their own files
CREATE POLICY "Users can only delete their own storage files"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'saree'
        AND auth.uid() = owner
    );
