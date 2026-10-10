-- ==========================================================
-- Saree Catalogue Generator - Shared Image Library Migration
-- Run this in your Supabase Project -> SQL Editor
-- ==========================================================

-- 1. Safely update table constraints on public.images
-- Drop the owner-specific unique constraint if it exists
ALTER TABLE public.images DROP CONSTRAINT IF EXISTS unique_owner_serial_colour;

-- Ensure case-insensitive & space-normalized unique index across the entire shared library
-- This prevents User B from uploading an accidental duplicate of User A's photo
CREATE UNIQUE INDEX IF NOT EXISTS unique_shared_serial_normalized_colour 
ON public.images (serial, lower(trim(regexp_replace(colour, '\s+', ' ', 'g'))));

-- 2. Update Row Level Security (RLS) on public.images for Shared Access
ALTER TABLE public.images ENABLE ROW LEVEL SECURITY;

-- Allow all authenticated users to view all shared images
DROP POLICY IF EXISTS "Users can select own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can select shared images" ON public.images;
CREATE POLICY "Authenticated users can select shared images"
    ON public.images FOR SELECT
    USING (auth.role() = 'authenticated');

-- Allow all authenticated users to add photos to the shared library
DROP POLICY IF EXISTS "Users can insert own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can insert shared images" ON public.images;
CREATE POLICY "Authenticated users can insert shared images"
    ON public.images FOR INSERT
    WITH CHECK (auth.role() = 'authenticated');

-- Allow authenticated users to update shared images (e.g. metadata or replacing photo)
DROP POLICY IF EXISTS "Users can update own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can update shared images" ON public.images;
CREATE POLICY "Authenticated users can update shared images"
    ON public.images FOR UPDATE
    USING (auth.role() = 'authenticated')
    WITH CHECK (auth.role() = 'authenticated');

-- Allow authenticated users to delete shared images
DROP POLICY IF EXISTS "Users can delete own images" ON public.images;
DROP POLICY IF EXISTS "Authenticated users can delete shared images" ON public.images;
CREATE POLICY "Authenticated users can delete shared images"
    ON public.images FOR DELETE
    USING (auth.role() = 'authenticated');

-- 3. Update Storage RLS Policies for the 'saree' and 'saree-images' buckets
-- Ensure buckets exist
INSERT INTO storage.buckets (id, name, public)
VALUES ('saree', 'saree', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('saree-images', 'saree-images', false)
ON CONFLICT (id) DO NOTHING;

-- Allow all authenticated users to view/download any photo in the library
-- (Supports both legacy {user_id}/images/ paths and shared/images/ paths without duplicating files)
DROP POLICY IF EXISTS "Users can select own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can select saree images" ON storage.objects;
CREATE POLICY "Authenticated users can select saree images"
    ON storage.objects FOR SELECT
    USING (
        bucket_id IN ('saree', 'saree-images')
        AND auth.role() = 'authenticated'
    );

-- Allow authenticated users to upload new saree photos to the shared library
DROP POLICY IF EXISTS "Users can upload own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload saree images" ON storage.objects;
CREATE POLICY "Authenticated users can upload saree images"
    ON storage.objects FOR INSERT
    WITH CHECK (
        bucket_id IN ('saree', 'saree-images')
        AND auth.role() = 'authenticated'
    );

-- Allow authenticated users to update saree photos in the shared library
DROP POLICY IF EXISTS "Users can update own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update saree images" ON storage.objects;
CREATE POLICY "Authenticated users can update saree images"
    ON storage.objects FOR UPDATE
    USING (
        bucket_id IN ('saree', 'saree-images')
        AND auth.role() = 'authenticated'
    );

-- Allow authenticated users to delete saree photos from the shared library
DROP POLICY IF EXISTS "Users can delete own saree images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete saree images" ON storage.objects;
CREATE POLICY "Authenticated users can delete saree images"
    ON storage.objects FOR DELETE
    USING (
        bucket_id IN ('saree', 'saree-images')
        AND auth.role() = 'authenticated'
    );

-- ==========================================================
-- 4. CONFIRM STRICT PRIVACY FOR USER STOCK & CATALOGUE DATA
-- (The following tables and storage remain 100% PRIVATE to their owner)
-- ==========================================================

-- extracted_rows: strictly private
ALTER TABLE public.extracted_rows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can select own extracted rows" ON public.extracted_rows;
CREATE POLICY "Users can select own extracted rows"
    ON public.extracted_rows FOR SELECT
    USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can insert own extracted rows" ON public.extracted_rows;
CREATE POLICY "Users can insert own extracted rows"
    ON public.extracted_rows FOR INSERT
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can update own extracted rows" ON public.extracted_rows;
CREATE POLICY "Users can update own extracted rows"
    ON public.extracted_rows FOR UPDATE
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can delete own extracted rows" ON public.extracted_rows;
CREATE POLICY "Users can delete own extracted rows"
    ON public.extracted_rows FOR DELETE
    USING (auth.uid() = owner_id);

-- stock_uploads: strictly private
ALTER TABLE public.stock_uploads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can select own stock uploads" ON public.stock_uploads;
CREATE POLICY "Users can select own stock uploads"
    ON public.stock_uploads FOR SELECT
    USING (auth.uid() = owner_id);

-- sheet_mappings: strictly private
ALTER TABLE public.sheet_mappings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can select own sheet mappings" ON public.sheet_mappings;
CREATE POLICY "Users can select own sheet mappings"
    ON public.sheet_mappings FOR SELECT
    USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can insert own sheet mappings" ON public.sheet_mappings;
CREATE POLICY "Users can insert own sheet mappings"
    ON public.sheet_mappings FOR INSERT
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can update own sheet mappings" ON public.sheet_mappings;
CREATE POLICY "Users can update own sheet mappings"
    ON public.sheet_mappings FOR UPDATE
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can delete own sheet mappings" ON public.sheet_mappings;
CREATE POLICY "Users can delete own sheet mappings"
    ON public.sheet_mappings FOR DELETE
    USING (auth.uid() = owner_id);

-- catalogues: strictly private
ALTER TABLE public.catalogues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can select own catalogues" ON public.catalogues;
CREATE POLICY "Users can select own catalogues"
    ON public.catalogues FOR SELECT
    USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can insert own catalogues" ON public.catalogues;
CREATE POLICY "Users can insert own catalogues"
    ON public.catalogues FOR INSERT
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can update own catalogues" ON public.catalogues;
CREATE POLICY "Users can update own catalogues"
    ON public.catalogues FOR UPDATE
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can delete own catalogues" ON public.catalogues;
CREATE POLICY "Users can delete own catalogues"
    ON public.catalogues FOR DELETE
    USING (auth.uid() = owner_id);
