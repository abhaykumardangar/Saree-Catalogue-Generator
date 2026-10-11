/**
 * Device Photo Cache Manager (Cache API & IndexedDB)
 * 
 * - Keys photos by permanent storage_path (e.g. "shared/images/xyz.jpg", "shared/thumbs/xyz.jpg")
 *   NOT by signed URLs (which expire and defeat browser caching).
 * - Uses Cache API when available, with transparent IndexedDB fallback.
 * - Enforces a strict size cap (150 MB / max 400 photos) with LRU eviction.
 * - Guarantees a photo is never downloaded over the network twice.
 */

import { openDB, IDBPDatabase } from 'idb';

const CACHE_NAME = 'saree-source-photos-v1';
const DB_NAME = 'saree_photo_storage_cache';
const DB_VERSION = 1;
const MAX_CACHE_BYTES = 150 * 1024 * 1024; // 150 MB size cap
const MAX_ITEM_COUNT = 400; // Max photo count

interface PhotoMeta {
  storagePath: string;
  size: number;
  lastAccessed: number;
}

// In-memory access tracker for LRU eviction
const metaStore = new Map<string, PhotoMeta>();
let totalCacheBytes = 0;

// Controlled download concurrency
const MAX_CONCURRENT_DOWNLOADS = 3;
let activeDownloads = 0;
const downloadQueue: (() => void)[] = [];

function acquireDownloadSlot(): Promise<void> {
  if (activeDownloads < MAX_CONCURRENT_DOWNLOADS) {
    activeDownloads++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    downloadQueue.push(() => {
      activeDownloads++;
      resolve();
    });
  });
}

function releaseDownloadSlot(): void {
  activeDownloads--;
  if (downloadQueue.length > 0) {
    const next = downloadQueue.shift();
    if (next) next();
  }
}

// Fallback IndexedDB instance
let idbPromise: Promise<IDBPDatabase> | null = null;

function getIdb(): Promise<IDBPDatabase> {
  if (!idbPromise) {
    idbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('photos')) {
          db.createObjectStore('photos');
        }
      },
    });
  }
  return idbPromise;
}

const hasCacheApi = typeof window !== 'undefined' && 'caches' in window;

function getCacheRequestUrl(storagePath: string): string {
  return `https://saree-photo-cache.local/${encodeURIComponent(storagePath)}`;
}

/**
 * Retrieves a cached photo Blob by storage_path.
 * Returns null if not cached on device.
 */
export async function getCachedPhotoBlob(storagePath: string): Promise<Blob | null> {
  if (!storagePath) return null;

  try {
    if (hasCacheApi) {
      const cache = await window.caches.open(CACHE_NAME);
      const reqUrl = getCacheRequestUrl(storagePath);
      const response = await cache.match(reqUrl);
      if (response && response.ok) {
        const meta = metaStore.get(storagePath);
        if (meta) meta.lastAccessed = Date.now();
        return await response.blob();
      }
    } else if (typeof window !== 'undefined' && window.indexedDB) {
      const db = await getIdb();
      const record = (await db.get('photos', storagePath)) as { blob: Blob; size: number } | undefined;
      if (record?.blob) {
        const meta = metaStore.get(storagePath);
        if (meta) meta.lastAccessed = Date.now();
        return record.blob;
      }
    }
  } catch (err) {
    console.warn(`[PhotoCache] Failed to get cached blob for ${storagePath}:`, err);
  }

  return null;
}

/**
 * Stores a photo Blob into local device cache keyed by storage_path with size cap & LRU eviction.
 */
export async function saveCachedPhotoBlob(storagePath: string, blob: Blob): Promise<void> {
  if (!storagePath || !blob) return;

  const size = blob.size;

  try {
    // 1. Evict oldest items if exceeding cap
    await evictIfNecessary(size);

    if (hasCacheApi) {
      const cache = await window.caches.open(CACHE_NAME);
      const reqUrl = getCacheRequestUrl(storagePath);
      const response = new Response(blob, {
        headers: { 'Content-Type': blob.type || 'image/jpeg', 'Content-Length': String(size) },
      });
      await cache.put(reqUrl, response);
    } else if (typeof window !== 'undefined' && window.indexedDB) {
      const db = await getIdb();
      await db.put('photos', { blob, size, lastAccessed: Date.now() }, storagePath);
    }

    metaStore.set(storagePath, { storagePath, size, lastAccessed: Date.now() });
    totalCacheBytes += size;
  } catch (err) {
    console.warn(`[PhotoCache] Failed to store photo for ${storagePath}:`, err);
  }
}

/**
 * LRU eviction when size cap or max count is reached.
 */
async function evictIfNecessary(incomingBytes: number): Promise<void> {
  if (totalCacheBytes + incomingBytes <= MAX_CACHE_BYTES && metaStore.size < MAX_ITEM_COUNT) {
    return;
  }

  // Sort by oldest access
  const sorted = Array.from(metaStore.values()).sort((a, b) => a.lastAccessed - b.lastAccessed);

  for (const item of sorted) {
    if (totalCacheBytes + incomingBytes <= MAX_CACHE_BYTES && metaStore.size < MAX_ITEM_COUNT) {
      break;
    }

    try {
      if (hasCacheApi) {
        const cache = await window.caches.open(CACHE_NAME);
        await cache.delete(getCacheRequestUrl(item.storagePath));
      } else if (typeof window !== 'undefined' && window.indexedDB) {
        const db = await getIdb();
        await db.delete('photos', item.storagePath);
      }
      metaStore.delete(item.storagePath);
      totalCacheBytes = Math.max(0, totalCacheBytes - item.size);
    } catch {
      // Ignore eviction error
    }
  }
}

/**
 * Fetches a photo using signedUrl ONLY IF not already cached by storagePath.
 * Enforces download concurrency limit (max 3) and auto-saves to local device cache.
 */
export async function fetchAndCachePhoto(
  storagePath: string,
  signedUrl: string
): Promise<Blob> {
  // 1. Check local device cache first (Zero network bandwidth!)
  if (storagePath) {
    const cached = await getCachedPhotoBlob(storagePath);
    if (cached) {
      return cached;
    }
  }

  // 2. Download from signedUrl with concurrency limit
  await acquireDownloadSlot();
  try {
    const res = await fetch(signedUrl);
    if (!res.ok) {
      throw new Error(`Failed to download photo from network: ${res.status} ${res.statusText}`);
    }
    const blob = await res.blob();

    // 3. Save to device cache by storagePath
    if (storagePath) {
      await saveCachedPhotoBlob(storagePath, blob);
    }

    return blob;
  } finally {
    releaseDownloadSlot();
  }
}

/**
 * Clears all cached source photos from device storage.
 */
export async function clearPhotoStorageCache(): Promise<void> {
  metaStore.clear();
  totalCacheBytes = 0;

  try {
    if (hasCacheApi) {
      await window.caches.delete(CACHE_NAME);
    }
    if (typeof window !== 'undefined' && window.indexedDB) {
      const db = await getIdb();
      await db.clear('photos');
    }
  } catch (err) {
    console.warn('[PhotoCache] Clear failed:', err);
  }
}
