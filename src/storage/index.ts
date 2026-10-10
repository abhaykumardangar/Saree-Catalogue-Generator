import { supabase } from '../lib/supabase';

export interface StoredImage {
  id: string;
  ownerId?: string;
  serial: string;
  colour: string;
  design_name?: string | null;
  storage_path: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  blob?: Blob;
  thumbnailBlob?: Blob;
  created_at: string;
}

export interface ExtractedRowItem {
  id: string;
  ownerId?: string;
  serial: string | null;
  colour: string | null;
  design: string | null;
  pcs: string | null;
}

export interface GeneratedCatalogue {
  id: string;
  ownerId?: string;
  serial: string;
  storage_path: string;
  imageUrl?: string;
  blob?: Blob;
  created_at: string;
}

export interface ColumnMappingConfig {
  ownerId?: string;
  sheetName: string;
  combinedCol?: string;
  serialCol?: string;
  colourCol?: string;
  designCol?: string;
  pcsCols?: string[];
}

const BUCKET_NAME = 'saree';
const SIGNED_URL_EXPIRY_SECONDS = 3600; // 1 hour

// In-memory cache for signed URLs so scrolling remains instant without constant re-fetching
interface CachedSignedUrl {
  url: string;
  expiresAt: number;
}
const signedUrlCache = new Map<string, CachedSignedUrl>();

/**
 * Helper to upload with a single retry on failure for flaky mobile connections
 */
async function uploadWithRetry(
  path: string,
  blob: Blob,
  contentType: string = 'image/jpeg'
): Promise<void> {
  let attempt = 0;
  let lastError: Error | null = null;

  while (attempt < 2) {
    attempt++;
    const { error } = await supabase.storage.from(BUCKET_NAME).upload(path, blob, {
      contentType,
      upsert: true,
    });

    if (!error) return;

    lastError = new Error(error.message);
    if (attempt < 2) {
      // Small delay before retry
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  throw lastError || new Error(`Failed to upload ${path}`);
}

/**
 * Batch generates signed URLs for paths not already present in memory cache
 */
async function ensureSignedUrls(paths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const now = Date.now();
  const toFetch: string[] = [];

  for (const path of paths) {
    if (!path) continue;
    const cached = signedUrlCache.get(path);
    if (cached && cached.expiresAt > now + 60 * 1000) {
      result.set(path, cached.url);
    } else {
      toFetch.push(path);
    }
  }

  if (toFetch.length > 0) {
    // createSignedUrls accepts up to batch limit
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrls(toFetch, SIGNED_URL_EXPIRY_SECONDS);

    if (!error && data) {
      data.forEach((item) => {
        if (item.signedUrl && item.path) {
          signedUrlCache.set(item.path, {
            url: item.signedUrl,
            expiresAt: now + (SIGNED_URL_EXPIRY_SECONDS - 60) * 1000,
          });
          result.set(item.path, item.signedUrl);
        }
      });
    }
  }

  return result;
}

/**
 * Returns all stored saree photos and signed URLs for the authenticated user.
 */
export async function listImages(_ownerId?: string): Promise<StoredImage[]> {
  const { data, error } = await supabase
    .from('images')
    .select('id, owner_id, serial, colour, design_name, storage_path, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  if (!data || data.length === 0) return [];

  // Collect full and thumb paths for signed URL batch generation
  const pathsToSign: string[] = [];
  data.forEach((row) => {
    if (row.storage_path) {
      pathsToSign.push(row.storage_path);
      const thumbPath = row.storage_path.replace('/images/', '/thumbs/');
      pathsToSign.push(thumbPath);
    }
  });

  const signedUrls = await ensureSignedUrls(pathsToSign);

  return data.map((row) => {
    const thumbPath = row.storage_path?.replace('/images/', '/thumbs/');
    return {
      id: row.id,
      ownerId: row.owner_id,
      serial: row.serial,
      colour: row.colour,
      design_name: row.design_name,
      storage_path: row.storage_path,
      imageUrl: row.storage_path ? signedUrls.get(row.storage_path) : undefined,
      thumbnailUrl: thumbPath ? signedUrls.get(thumbPath) : undefined,
      created_at: row.created_at,
    };
  });
}

/**
 * Adds a new saree photo: uploads full photo and thumb to private bucket 'saree',
 * and inserts row into 'images' table.
 */
export async function addImage(
  data: {
    serial: string;
    colour: string;
    design_name?: string | null;
    blob: Blob;
    thumbnailBlob?: Blob;
  },
  _ownerId?: string
): Promise<StoredImage> {
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData.user) {
    throw new Error('You must be logged in to upload images.');
  }
  const userId = authData.user.id;
  const fileId = crypto.randomUUID ? crypto.randomUUID() : `img_${Date.now()}`;

  const imagePath = `${userId}/images/${fileId}.jpg`;
  const thumbPath = `${userId}/thumbs/${fileId}.jpg`;

  // 1. Upload photo files sequentially with retry
  await uploadWithRetry(imagePath, data.blob, 'image/jpeg');
  await uploadWithRetry(thumbPath, data.thumbnailBlob || data.blob, 'image/jpeg');

  // 2. Insert record into database
  const { data: inserted, error: dbErr } = await supabase
    .from('images')
    .insert({
      serial: data.serial.trim(),
      colour: data.colour.trim(),
      design_name: data.design_name?.trim() || null,
      storage_path: imagePath,
    })
    .select('id, owner_id, serial, colour, design_name, storage_path, created_at')
    .single();

  if (dbErr) {
    // Clean up uploaded files if DB insert fails
    await supabase.storage.from(BUCKET_NAME).remove([imagePath, thumbPath]);
    throw new Error(dbErr.message);
  }

  // 3. Pre-cache signed URLs
  const signedUrls = await ensureSignedUrls([imagePath, thumbPath]);

  return {
    id: inserted.id,
    ownerId: inserted.owner_id,
    serial: inserted.serial,
    colour: inserted.colour,
    design_name: inserted.design_name,
    storage_path: inserted.storage_path,
    imageUrl: signedUrls.get(imagePath),
    thumbnailUrl: signedUrls.get(thumbPath),
    created_at: inserted.created_at,
  };
}

/**
 * Updates metadata or replaces the photo for an image.
 */
export async function updateImage(
  id: string,
  updates: Partial<Pick<StoredImage, 'serial' | 'colour' | 'design_name' | 'blob' | 'thumbnailBlob'>>,
  _ownerId?: string
): Promise<StoredImage> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Not authenticated');
  const userId = authData.user.id;

  // If new photo blob provided, upload replacement and remove old files
  let newStoragePath: string | undefined = undefined;

  if (updates.blob) {
    const { data: existing } = await supabase
      .from('images')
      .select('storage_path')
      .eq('id', id)
      .single();

    const fileId = crypto.randomUUID ? crypto.randomUUID() : `img_${Date.now()}`;
    const imagePath = `${userId}/images/${fileId}.jpg`;
    const thumbPath = `${userId}/thumbs/${fileId}.jpg`;

    await uploadWithRetry(imagePath, updates.blob, 'image/jpeg');
    await uploadWithRetry(thumbPath, updates.thumbnailBlob || updates.blob, 'image/jpeg');

    // Remove old files
    if (existing?.storage_path) {
      const oldThumb = existing.storage_path.replace('/images/', '/thumbs/');
      await supabase.storage.from(BUCKET_NAME).remove([existing.storage_path, oldThumb]);
      signedUrlCache.delete(existing.storage_path);
      signedUrlCache.delete(oldThumb);
    }

    newStoragePath = imagePath;
  }

  const updatePayload: Record<string, unknown> = {};
  if (updates.serial !== undefined) updatePayload.serial = updates.serial.trim();
  if (updates.colour !== undefined) updatePayload.colour = updates.colour.trim();
  if (updates.design_name !== undefined) updatePayload.design_name = updates.design_name?.trim() || null;
  if (newStoragePath) updatePayload.storage_path = newStoragePath;

  const { data: updated, error } = await supabase
    .from('images')
    .update(updatePayload)
    .eq('id', id)
    .select('id, owner_id, serial, colour, design_name, storage_path, created_at')
    .single();

  if (error) throw new Error(error.message);

  const thumbPath = updated.storage_path?.replace('/images/', '/thumbs/');
  const pathsToSign: string[] = [];
  if (updated.storage_path) pathsToSign.push(updated.storage_path);
  if (thumbPath) pathsToSign.push(thumbPath);

  const signedUrls = await ensureSignedUrls(pathsToSign);

  return {
    id: updated.id,
    ownerId: updated.owner_id,
    serial: updated.serial,
    colour: updated.colour,
    design_name: updated.design_name,
    storage_path: updated.storage_path,
    imageUrl: updated.storage_path ? signedUrls.get(updated.storage_path) : undefined,
    thumbnailUrl: thumbPath ? signedUrls.get(thumbPath) : undefined,
    created_at: updated.created_at,
  };
}

/**
 * Deletes an image: removes the photo & thumbnail from storage, and deletes the row from 'images'.
 */
export async function deleteImage(id: string, _ownerId?: string): Promise<void> {
  const { data: existing } = await supabase
    .from('images')
    .select('storage_path')
    .eq('id', id)
    .single();

  if (existing?.storage_path) {
    const thumbPath = existing.storage_path.replace('/images/', '/thumbs/');
    await supabase.storage.from(BUCKET_NAME).remove([existing.storage_path, thumbPath]);
    signedUrlCache.delete(existing.storage_path);
    signedUrlCache.delete(thumbPath);
  }

  const { error } = await supabase.from('images').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * Saves extracted stock sheet rows to the 'extracted_rows' table for the current user.
 */
export async function saveExtractedRows(
  rows: Omit<ExtractedRowItem, 'ownerId'>[],
  _ownerId?: string
): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Not authenticated');

  // 1. Delete previous extracted rows for this user
  await supabase.from('extracted_rows').delete().eq('owner_id', authData.user.id);

  // 2. Insert new extracted rows
  if (rows.length > 0) {
    const payload = rows.map((r) => ({
      serial: r.serial,
      colour: r.colour,
      design: r.design,
      pcs: r.pcs,
    }));
    const { error } = await supabase.from('extracted_rows').insert(payload);
    if (error) throw new Error(error.message);
  }
}

/**
 * Retrieves all saved extracted stock sheet rows for the current user.
 */
export async function getExtractedRows(_ownerId?: string): Promise<ExtractedRowItem[]> {
  const { data, error } = await supabase
    .from('extracted_rows')
    .select('id, owner_id, serial, colour, design, pcs')
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);

  return (data || []).map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    serial: r.serial,
    colour: r.colour,
    design: r.design,
    pcs: r.pcs,
  }));
}

/**
 * Saves generated catalogue cards to {user_id}/catalogues/{serial}.jpg and 'catalogues' table.
 */
export async function saveGeneratedCatalogues(
  catalogues: { serial: string; blob: Blob }[],
  _ownerId?: string
): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Not authenticated');
  const userId = authData.user.id;

  for (const item of catalogues) {
    const storagePath = `${userId}/catalogues/${item.serial}.jpg`;
    await uploadWithRetry(storagePath, item.blob, 'image/jpeg');

    // Upsert or insert catalogue row
    await supabase.from('catalogues').delete().eq('owner_id', userId).eq('serial', item.serial);
    await supabase.from('catalogues').insert({
      serial: item.serial,
      storage_path: storagePath,
    });
  }
}

/**
 * Gets all generated catalogues for the current user.
 */
export async function getGeneratedCatalogues(_ownerId?: string): Promise<GeneratedCatalogue[]> {
  const { data, error } = await supabase
    .from('catalogues')
    .select('id, owner_id, serial, storage_path, created_at')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return [];

  const paths = data.map((c) => c.storage_path).filter(Boolean);
  const signedUrls = await ensureSignedUrls(paths);

  return data.map((c) => ({
    id: c.id,
    ownerId: c.owner_id,
    serial: c.serial,
    storage_path: c.storage_path,
    imageUrl: signedUrls.get(c.storage_path),
    created_at: c.created_at,
  }));
}

/**
 * Saves column mapping configuration for a sheet name in 'sheet_mappings' table.
 */
export async function saveSheetMapping(
  sheetName: string,
  mapping: Record<string, unknown>,
  _ownerId?: string
): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Not authenticated');

  // Replace mapping for this sheet name
  await supabase
    .from('sheet_mappings')
    .delete()
    .eq('owner_id', authData.user.id)
    .eq('sheet_name', sheetName.trim());

  const { error } = await supabase.from('sheet_mappings').insert({
    sheet_name: sheetName.trim(),
    mapping,
  });

  if (error) throw new Error(error.message);
}

/**
 * Gets saved column mapping for a sheet name from 'sheet_mappings' table.
 */
export async function getSheetMapping(
  sheetName: string,
  _ownerId?: string
): Promise<ColumnMappingConfig | undefined> {
  const { data, error } = await supabase
    .from('sheet_mappings')
    .select('owner_id, sheet_name, mapping')
    .eq('sheet_name', sheetName.trim())
    .maybeSingle();

  if (error || !data) return undefined;

  return {
    ownerId: data.owner_id,
    sheetName: data.sheet_name,
    ...(typeof data.mapping === 'object' ? data.mapping : {}),
  } as ColumnMappingConfig;
}

/**
 * RULE: NEW STOCK FILE REPLACES THE OLD ONE
 * Deletes ONLY:
 *   a) user's extracted_rows
 *   b) catalogues rows
 *   c) files under {user_id}/catalogues
 *
 * It must NEVER touch the images table or {user_id}/images and {user_id}/thumbs.
 */
export async function clearAllStockData(_ownerId?: string): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return;
  const userId = authData.user.id;

  // 1. Delete extracted_rows
  await supabase.from('extracted_rows').delete().eq('owner_id', userId);

  // 2. Delete files under {user_id}/catalogues
  const { data: files } = await supabase.storage
    .from(BUCKET_NAME)
    .list(`${userId}/catalogues`);

  if (files && files.length > 0) {
    const pathsToRemove = files.map((f) => `${userId}/catalogues/${f.name}`);
    await supabase.storage.from(BUCKET_NAME).remove(pathsToRemove);
    pathsToRemove.forEach((p) => signedUrlCache.delete(p));
  }

  // 3. Delete catalogues rows
  await supabase.from('catalogues').delete().eq('owner_id', userId);
}

/**
 * Deletes ALL user data (images, stock rows, catalogues, sheet mappings, storage files).
 * Requires double confirmation from user in the UI.
 */
export async function clearAllLocalData(_ownerId?: string): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return;
  const userId = authData.user.id;

  // Delete all storage files under user's directory
  for (const folder of ['images', 'thumbs', 'catalogues']) {
    const { data: files } = await supabase.storage
      .from(BUCKET_NAME)
      .list(`${userId}/${folder}`);

    if (files && files.length > 0) {
      const pathsToRemove = files.map((f) => `${userId}/${folder}/${f.name}`);
      await supabase.storage.from(BUCKET_NAME).remove(pathsToRemove);
      pathsToRemove.forEach((p) => signedUrlCache.delete(p));
    }
  }

  // Delete from all tables
  await supabase.from('extracted_rows').delete().eq('owner_id', userId);
  await supabase.from('catalogues').delete().eq('owner_id', userId);
  await supabase.from('sheet_mappings').delete().eq('owner_id', userId);
  await supabase.from('images').delete().eq('owner_id', userId);

  signedUrlCache.clear();
}
