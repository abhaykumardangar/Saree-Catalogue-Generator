-- ==========================================================
-- Saree Catalogue Generator - Supabase Database Schema & Storage
-- Run this in your Supabase Project -> SQL Editor
-- ==========================================================

-- 1. Create tables

-- images: Stores saree photo metadata
create table if not exists public.images (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    serial text not null,
    colour text not null,
    design_name text,
    storage_path text not null,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    constraint unique_owner_serial_colour unique (owner_id, serial, colour)
);

-- stock_uploads: Stores uploaded stock sheet documents (PDF or image)
create table if not exists public.stock_uploads (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    file_path text not null,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- extracted_rows: Stores rows extracted from the stock sheet
create table if not exists public.extracted_rows (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    upload_id uuid references public.stock_uploads(id) on delete cascade,
    serial text,
    colour text,
    design text,
    pcs text,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Enable Row Level Security (RLS) on all tables
alter table public.images enable row level security;
alter table public.stock_uploads enable row level security;
alter table public.extracted_rows enable row level security;

-- 3. RLS Policies for images
create policy "Users can select own images"
    on public.images for select
    using (auth.uid() = owner_id);

create policy "Users can insert own images"
    on public.images for insert
    with check (auth.uid() = owner_id);

create policy "Users can update own images"
    on public.images for update
    using (auth.uid() = owner_id)
    with check (auth.uid() = owner_id);

create policy "Users can delete own images"
    on public.images for delete
    using (auth.uid() = owner_id);

-- 4. RLS Policies for stock_uploads
create policy "Users can select own stock uploads"
    on public.stock_uploads for select
    using (auth.uid() = owner_id);

create policy "Users can insert own stock uploads"
    on public.stock_uploads for insert
    with check (auth.uid() = owner_id);

create policy "Users can update own stock uploads"
    on public.stock_uploads for update
    using (auth.uid() = owner_id)
    with check (auth.uid() = owner_id);

create policy "Users can delete own stock uploads"
    on public.stock_uploads for delete
    using (auth.uid() = owner_id);

-- 5. RLS Policies for extracted_rows
create policy "Users can select own extracted rows"
    on public.extracted_rows for select
    using (auth.uid() = owner_id);

create policy "Users can insert own extracted rows"
    on public.extracted_rows for insert
    with check (auth.uid() = owner_id);

create policy "Users can update own extracted rows"
    on public.extracted_rows for update
    using (auth.uid() = owner_id)
    with check (auth.uid() = owner_id);

create policy "Users can delete own extracted rows"
    on public.extracted_rows for delete
    using (auth.uid() = owner_id);

-- 6. Storage Buckets (Private)
insert into storage.buckets (id, name, public)
values ('saree-images', 'saree-images', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('stock-sheets', 'stock-sheets', false)
on conflict (id) do nothing;

-- 7. Storage RLS Policies (Files must be under {user_id}/...)
create policy "Users can select own saree images"
    on storage.objects for select
    using (
        bucket_id = 'saree-images'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

create policy "Users can upload own saree images"
    on storage.objects for insert
    with check (
        bucket_id = 'saree-images'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

create policy "Users can update own saree images"
    on storage.objects for update
    using (
        bucket_id = 'saree-images'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

create policy "Users can delete own saree images"
    on storage.objects for delete
    using (
        bucket_id = 'saree-images'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

create policy "Users can select own stock sheets"
    on storage.objects for select
    using (
        bucket_id = 'stock-sheets'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

create policy "Users can upload own stock sheets"
    on storage.objects for insert
    with check (
        bucket_id = 'stock-sheets'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

create policy "Users can delete own stock sheets"
    on storage.objects for delete
    using (
        bucket_id = 'stock-sheets'
        and auth.uid()::text = (storage.foldername(name))[1]
    );
