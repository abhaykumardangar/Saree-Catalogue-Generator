import { supabase } from '../lib/supabase';
import { deleteUserCachedCatalogues } from './catalogueCache';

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

export const BUCKET_NAME = 'saree';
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

    const statusCode = (error as unknown as { statusCode?: string; status?: number }).statusCode ||
                       (error as unknown as { status?: number }).status || '403';
    const code = (error as unknown as { code?: string }).code || 'StorageError';
    
    console.error(`[Storage Upload Attempt ${attempt} Failed]:`, {
      path,
      bucket: BUCKET_NAME,
      message: error.message,
      statusCode,
      code,
    });

    lastError = new Error(
      `Storage upload failed for "${path}": ${error.message} (Status: ${statusCode}, Code: ${code})`
    );

    if (attempt < 2) {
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
    try {
      const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrls(toFetch, SIGNED_URL_EXPIRY_SECONDS);

      if (error) {
        console.warn('createSignedUrls batch error:', error.message);
      }

      if (data) {
        data.forEach((item) => {
          const url = item.signedUrl || (item as unknown as { signedURL?: string }).signedURL;
          if (url && item.path) {
            signedUrlCache.set(item.path, {
              url,
              expiresAt: now + (SIGNED_URL_EXPIRY_SECONDS - 60) * 1000,
            });
            result.set(item.path, url);
          }
        });
      }
    } catch (err) {
      console.warn('Batch sign error, attempting single fallback:', err);
    }

    // Fallback for any paths that didn't get signed in the batch
    for (const path of toFetch) {
      if (!result.has(path)) {
        try {
          const { data: single } = await supabase.storage
            .from(BUCKET_NAME)
            .createSignedUrl(path, SIGNED_URL_EXPIRY_SECONDS);
          const singleUrl = single?.signedUrl || (single as unknown as { signedURL?: string })?.signedURL;
          if (singleUrl) {
            signedUrlCache.set(path, {
              url: singleUrl,
              expiresAt: now + (SIGNED_URL_EXPIRY_SECONDS - 60) * 1000,
            });
            result.set(path, singleUrl);
          }
        } catch {
          // ignore individual fallback error
        }
      }
    }
  }

  return result;
}

/**
 * Returns all stored saree photos and signed URLs from the global shared library.
 * Available to every authenticated user.
 */
export async function listImages(_ownerId?: string): Promise<StoredImage[]> {
  // GLOBAL SHARED LIBRARY: All authenticated users can view all shared photos
  const query = supabase
    .from('images')
    .select('id, owner_id, serial, colour, design_name, storage_path, created_at')
    .order('created_at', { ascending: false });

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching images:', error);
    throw new Error(error.message);
  }

  if (!data || data.length === 0) return [];

  const pathsToSign: string[] = [];
  data.forEach((row) => {
    if (row.storage_path) {
      pathsToSign.push(row.storage_path);
      const thumbPath = row.storage_path.includes('/images/')
        ? row.storage_path.replace('/images/', '/thumbs/')
        : row.storage_path;
      if (thumbPath !== row.storage_path) {
        pathsToSign.push(thumbPath);
      }
    }
  });

  const signedUrls = await ensureSignedUrls(pathsToSign);

  return data.map((row) => {
    const thumbPath = row.storage_path?.includes('/images/')
      ? row.storage_path.replace('/images/', '/thumbs/')
      : row.storage_path;
    const mainUrl = row.storage_path ? signedUrls.get(row.storage_path) : undefined;
    const thumbUrl = thumbPath ? signedUrls.get(thumbPath) : undefined;

    return {
      id: row.id,
      ownerId: row.owner_id,
      serial: row.serial,
      colour: row.colour,
      design_name: row.design_name,
      storage_path: row.storage_path,
      imageUrl: mainUrl || thumbUrl,
      thumbnailUrl: thumbUrl || mainUrl,
      created_at: row.created_at,
    };
  });
}

/**
 * Adds a new saree photo to the global shared library.
 * Uploads to shared storage path and makes it available to all authenticated users.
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
  const cleanSerial = data.serial.trim();
  const cleanColour = data.colour.trim();

  // Check if serial + colour already exists in shared library from another user
  const { data: existingRows } = await supabase
    .from('images')
    .select('id, owner_id, serial, colour')
    .ilike('serial', cleanSerial)
    .ilike('colour', cleanColour);

  const existingOther = existingRows?.find((r) => r.owner_id && r.owner_id !== userId);
  if (existingOther) {
    throw new Error(
      `Photo for serial "${cleanSerial}" and colour "${cleanColour}" is already in the shared library. You can use the existing photo.`
    );
  }

  const fileId = crypto.randomUUID ? crypto.randomUUID() : `img_${Date.now()}`;
  const imagePath = `shared/images/${fileId}.jpg`;
  const thumbPath = `shared/thumbs/${fileId}.jpg`;

  await uploadWithRetry(imagePath, data.blob, 'image/jpeg');
  await uploadWithRetry(thumbPath, data.thumbnailBlob || data.blob, 'image/jpeg');

  const { data: inserted, error: dbErr } = await supabase
    .from('images')
    .insert({
      owner_id: userId,
      serial: data.serial.trim(),
      colour: data.colour.trim(),
      design_name: data.design_name?.trim() || null,
      storage_path: imagePath,
    })
    .select('id, owner_id, serial, colour, design_name, storage_path, created_at')
    .single();

  if (dbErr) {
    console.error('[Database Insert Failed for images]:', {
      message: dbErr.message,
      code: dbErr.code,
      details: dbErr.details,
      hint: dbErr.hint,
      userId,
      imagePath,
    });
    try {
      await supabase.storage.from(BUCKET_NAME).remove([imagePath, thumbPath]);
    } catch {
      // Ignore cleanup error on failed insert
    }
    throw new Error(`Database insert failed: ${dbErr.message} (Code: ${dbErr.code || 'RLS_ERROR'})`);
  }

  const signedUrls = await ensureSignedUrls([imagePath, thumbPath]);
  const mainUrl = signedUrls.get(imagePath);
  const thumbUrl = signedUrls.get(thumbPath);

  return {
    id: inserted.id,
    ownerId: inserted.owner_id,
    serial: inserted.serial,
    colour: inserted.colour,
    design_name: inserted.design_name,
    storage_path: inserted.storage_path,
    imageUrl: mainUrl || thumbUrl,
    thumbnailUrl: thumbUrl || mainUrl,
    created_at: inserted.created_at,
  };
}

/**
 * Updates metadata or replaces the photo for an image in the shared library.
 */
export async function updateImage(
  id: string,
  updates: Partial<Pick<StoredImage, 'serial' | 'colour' | 'design_name' | 'blob' | 'thumbnailBlob'>>,
  _ownerId?: string
): Promise<StoredImage> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Not authenticated');

  let newStoragePath: string | undefined = undefined;

  if (updates.blob) {
    const { data: existing } = await supabase
      .from('images')
      .select('storage_path')
      .eq('id', id)
      .single();

    const fileId = crypto.randomUUID ? crypto.randomUUID() : `img_${Date.now()}`;
    const imagePath = `shared/images/${fileId}.jpg`;
    const thumbPath = `shared/thumbs/${fileId}.jpg`;

    await uploadWithRetry(imagePath, updates.blob, 'image/jpeg');
    await uploadWithRetry(thumbPath, updates.thumbnailBlob || updates.blob, 'image/jpeg');

    if (existing?.storage_path) {
      try {
        const oldThumb = existing.storage_path.includes('/images/')
          ? existing.storage_path.replace('/images/', '/thumbs/')
          : existing.storage_path;
        await supabase.storage.from(BUCKET_NAME).remove([existing.storage_path, oldThumb]);
        signedUrlCache.delete(existing.storage_path);
        signedUrlCache.delete(oldThumb);
      } catch (err) {
        console.warn('Storage cleanup warning during image replace:', err);
      }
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

  const thumbPath = updated.storage_path?.includes('/images/')
    ? updated.storage_path.replace('/images/', '/thumbs/')
    : updated.storage_path;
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
 * Deletes an image from the shared library.
 */
export async function deleteImage(id: string, _ownerId?: string): Promise<void> {
  const { data: existing } = await supabase
    .from('images')
    .select('storage_path')
    .eq('id', id)
    .single();

  if (existing?.storage_path) {
    try {
      const thumbPath = existing.storage_path.includes('/images/')
        ? existing.storage_path.replace('/images/', '/thumbs/')
        : existing.storage_path;
      await supabase.storage.from(BUCKET_NAME).remove([existing.storage_path, thumbPath]);
      signedUrlCache.delete(existing.storage_path);
      signedUrlCache.delete(thumbPath);
    } catch (err) {
      console.warn('Storage removal warning during image delete:', err);
    }
  }

  const { error } = await supabase.from('images').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * Saves extracted stock sheet rows for the active profile/user.
 */
export async function saveExtractedRows(
  rows: Omit<ExtractedRowItem, 'ownerId'>[],
  _ownerId?: string
): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user?.id) {
    throw new Error('Authentication required: user must be logged in to save stock sheet rows.');
  }
  const userId = authData.user.id;

  try {
    if (authData.user) {
      await supabase.from('extracted_rows').delete().eq('owner_id', userId);

      if (rows.length > 0) {
        const payload = rows.map((r) => ({
          owner_id: userId,
          serial: r.serial,
          colour: r.colour,
          design: r.design,
          pcs: r.pcs,
        }));

        const BATCH_SIZE = 200;
        for (let i = 0; i < payload.length; i += BATCH_SIZE) {
          const chunk = payload.slice(i, i + BATCH_SIZE);
          const { error } = await supabase.from('extracted_rows').insert(chunk);
          if (error) throw error;
        }
      }
    } else {
      localStorage.setItem('saree_extracted_rows', JSON.stringify(rows));
    }
  } catch (err) {
    console.warn('Database save warning, using local fallback:', err);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem('saree_extracted_rows', JSON.stringify(rows));
    }
  }
}

/**
 * Retrieves all saved extracted stock sheet rows for the active profile/user.
 */
export async function getExtractedRows(_ownerId?: string): Promise<ExtractedRowItem[]> {
  try {
    const { data: authData } = await supabase.auth.getUser();
    let query = supabase
      .from('extracted_rows')
      .select('id, owner_id, serial, colour, design, pcs')
      .order('created_at', { ascending: true })
      .limit(5000);

    if (authData?.user?.id) {
      query = query.eq('owner_id', authData.user.id);
    }

    const { data, error } = await query;

    if (!error && data && data.length > 0) {
      return data.map((r) => ({
        id: r.id,
        ownerId: r.owner_id,
        serial: r.serial,
        colour: r.colour,
        design: r.design,
        pcs: r.pcs,
      }));
    }
  } catch (err) {
    // Fall back to local storage
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    const local = localStorage.getItem('saree_extracted_rows');
    if (local) {
      try {
        return JSON.parse(local);
      } catch (e) {}
    }
  }

  return [];
}

/**
 * Saves generated catalogue cards.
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

    await supabase.from('catalogues').delete().eq('owner_id', userId).eq('serial', item.serial);
    await supabase.from('catalogues').insert({
      owner_id: userId,
      serial: item.serial,
      storage_path: storagePath,
    });
  }
}

/**
 * Gets all generated catalogues for the active profile/user.
 * Strictly filtered by active owner_id to keep user catalogues private.
 */
export async function getGeneratedCatalogues(_ownerId?: string): Promise<GeneratedCatalogue[]> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return [];
  const userId = authData.user.id;

  const { data, error } = await supabase
    .from('catalogues')
    .select('id, owner_id, serial, storage_path, created_at')
    .eq('owner_id', userId)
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
 * Deletes a single generated catalogue by serial for the active user.
 */
export async function deleteGeneratedCatalogue(serial: string): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return;
  const userId = authData.user.id;
  const storagePath = `${userId}/catalogues/${serial}.jpg`;

  await supabase.storage.from(BUCKET_NAME).remove([storagePath]);
  signedUrlCache.delete(storagePath);
  await supabase.from('catalogues').delete().eq('owner_id', userId).eq('serial', serial);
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

  await supabase
    .from('sheet_mappings')
    .delete()
    .eq('owner_id', authData.user.id)
    .eq('sheet_name', sheetName.trim());

  const { error } = await supabase.from('sheet_mappings').insert({
    owner_id: authData.user.id,
    sheet_name: sheetName.trim(),
    mapping,
  });

  if (error) throw new Error(error.message);
}

/**
 * Gets saved column mapping for a sheet name.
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
 * Cleans up abandoned temporary stock upload files from storage for a user.
 */
export async function cleanupStorageTempFiles(userIdParam?: string): Promise<{ deletedCount: number; paths: string[] }> {
  try {
    let userId = userIdParam;
    if (!userId) {
      const { data } = await supabase.auth.getUser();
      userId = data?.user?.id;
    }
    if (!userId) return { deletedCount: 0, paths: [] };

    const prefixes = [`${userId}/temp`, `${userId}/stock_uploads`, `${userId}/uploads`];
    const deletedPaths: string[] = [];

    for (const prefix of prefixes) {
      const { data: files } = await supabase.storage.from(BUCKET_NAME).list(prefix);
      if (files && files.length > 0) {
        const paths = files.map((f) => `${prefix}/${f.name}`);
        await supabase.storage.from(BUCKET_NAME).remove(paths);
        deletedPaths.push(...paths);
      }
    }
    return { deletedCount: deletedPaths.length, paths: deletedPaths };
  } catch (err) {
    console.warn('[Storage] Temporary file cleanup notice:', err);
    return { deletedCount: 0, paths: [] };
  }
}

/**
 * RULE: NEW STOCK FILE REPLACES THE OLD ONE
 * Deletes ONLY extracted rows, temporary stock files and catalogues for the active user.
 */
export async function clearAllStockData(_ownerId?: string): Promise<void> {
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.removeItem('saree_extracted_rows');
  }

  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return;
  const userId = authData.user.id;

  try {
    await supabase.from('extracted_rows').delete().eq('owner_id', userId);

    // Clean up temporary stock files if any
    await cleanupStorageTempFiles(userId);

    const { data: files } = await supabase.storage
      .from(BUCKET_NAME)
      .list(`${userId}/catalogues`);

    if (files && files.length > 0) {
      const pathsToRemove = files.map((f) => `${userId}/catalogues/${f.name}`);
      await supabase.storage.from(BUCKET_NAME).remove(pathsToRemove);
      pathsToRemove.forEach((p) => signedUrlCache.delete(p));
    }

    await supabase.from('catalogues').delete().eq('owner_id', userId);

    // Delete user's cached catalogue blobs from IndexedDB when stock sheet is replaced
    await deleteUserCachedCatalogues(userId);
  } catch (err) {
    console.warn('Supabase clear stock data warning:', err);
  }
}

/**
 * Deletes user's private stock data and catalogues for the active account.
 * Preserves the global shared saree image library.
 */
export async function clearAllLocalData(_ownerId?: string): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return;
  const userId = authData.user.id;

  try {
    const { data: files } = await supabase.storage
      .from(BUCKET_NAME)
      .list(`${userId}/catalogues`);

    if (files && files.length > 0) {
      const pathsToRemove = files.map((f) => `${userId}/catalogues/${f.name}`);
      await supabase.storage.from(BUCKET_NAME).remove(pathsToRemove);
      pathsToRemove.forEach((p) => signedUrlCache.delete(p));
    }

    await cleanupStorageTempFiles(userId);
  } catch (err) {
    console.warn('Storage cleanup warning:', err);
  }

  await supabase.from('extracted_rows').delete().eq('owner_id', userId);
  await supabase.from('catalogues').delete().eq('owner_id', userId);
  await supabase.from('sheet_mappings').delete().eq('owner_id', userId);
  await deleteUserCachedCatalogues(userId);
  // NOTE: Shared images are NOT deleted when a user clears their stock sheet/catalogues.
}
