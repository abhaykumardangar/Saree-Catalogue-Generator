import { openDB, DBSchema, IDBPDatabase } from 'idb';

export interface CachedCatalogueRecord {
  serial: string;
  blob: Blob;
  designName?: string | null;
  created_at: string;
  ownerId?: string;
  syncedToCloud?: boolean;
}

interface SareeCatalogueCacheDB extends DBSchema {
  catalogues: {
    key: string;
    value: CachedCatalogueRecord;
    indexes: { 'by-created': string };
  };
}

const DB_NAME = 'saree_catalogue_local_cache';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<SareeCatalogueCacheDB>> | null = null;

function getCacheDB(): Promise<IDBPDatabase<SareeCatalogueCacheDB>> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.reject(new Error('IndexedDB is not available in this environment'));
  }

  if (!dbPromise) {
    dbPromise = openDB<SareeCatalogueCacheDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('catalogues')) {
          const store = db.createObjectStore('catalogues', { keyPath: 'serial' });
          store.createIndex('by-created', 'created_at');
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Retrieves all locally cached catalogues from IndexedDB.
 */
export async function getLocalCachedCatalogues(ownerId?: string): Promise<CachedCatalogueRecord[]> {
  try {
    const db = await getCacheDB();
    const all = await db.getAll('catalogues');
    if (!ownerId) return all;
    return all.filter((item) => !item.ownerId || item.ownerId === ownerId);
  } catch (err) {
    console.warn('Failed to read local catalogue cache from IndexedDB:', err);
    return [];
  }
}

/**
 * Saves or updates generated catalogues in IndexedDB.
 */
export async function saveLocalCachedCatalogues(items: CachedCatalogueRecord[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const db = await getCacheDB();
    const tx = db.transaction('catalogues', 'readwrite');
    for (const item of items) {
      await tx.store.put(item);
    }
    await tx.done;
  } catch (err) {
    console.warn('Failed to save to local catalogue cache:', err);
  }
}

/**
 * Deletes a single catalogue from IndexedDB by serial.
 */
export async function deleteLocalCachedCatalogue(serial: string): Promise<void> {
  try {
    const db = await getCacheDB();
    await db.delete('catalogues', serial);
  } catch (err) {
    console.warn(`Failed to delete local catalogue ${serial}:`, err);
  }
}

/**
 * Deletes all cached catalogue blobs belonging to a specific user.
 * Triggered when a user's stock sheet is replaced.
 */
export async function deleteUserCachedCatalogues(ownerId: string): Promise<void> {
  if (!ownerId) return;
  try {
    const db = await getCacheDB();
    const all = await db.getAll('catalogues');
    const tx = db.transaction('catalogues', 'readwrite');
    for (const item of all) {
      if (!item.ownerId || item.ownerId === ownerId) {
        await tx.store.delete(item.serial);
      }
    }
    await tx.done;
  } catch (err) {
    console.warn('Failed to delete user cached catalogues from IndexedDB:', err);
  }
}

/**
 * Retention rule: Removes cached catalogues older than maxAgeDays (default 14 days)
 * that are NOT part of the current active sheet.
 * CRITICAL: Never deletes the cache of the CURRENT active sheet automatically.
 */
export async function cleanupStaleCachedCatalogues(
  currentSheetSerials: Set<string>,
  maxAgeDays = 14
): Promise<number> {
  try {
    const db = await getCacheDB();
    const all = await db.getAll('catalogues');
    const now = Date.now();
    const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;
    let deletedCount = 0;

    const tx = db.transaction('catalogues', 'readwrite');
    for (const item of all) {
      // MANDATE: NEVER delete the cache of the CURRENT active sheet automatically
      if (currentSheetSerials.has(item.serial)) {
        continue;
      }

      const itemTime = item.created_at ? new Date(item.created_at).getTime() : 0;
      if (now - itemTime > maxAgeMs) {
        await tx.store.delete(item.serial);
        deletedCount++;
      }
    }
    await tx.done;
    return deletedCount;
  } catch (err) {
    console.warn('Failed to cleanup stale cached catalogues:', err);
    return 0;
  }
}

/**
 * Clears all cached catalogues from IndexedDB.
 */
export async function clearLocalCachedCatalogues(): Promise<void> {
  try {
    const db = await getCacheDB();
    await db.clear('catalogues');
  } catch (err) {
    console.warn('Failed to clear local catalogue cache:', err);
  }
}

/**
 * Approximate local storage used via navigator.storage.estimate()
 */
export async function getLocalStorageEstimate(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  formattedUsage: string;
  formattedQuota: string;
  percentUsed: number;
  isPersistent: boolean;
}> {
  let usageBytes = 0;
  let quotaBytes = 0;
  let isPersistent = false;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    if (navigator.storage.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        usageBytes = estimate.usage || 0;
        quotaBytes = estimate.quota || 0;
      } catch {}
    }
    if (navigator.storage.persisted) {
      try {
        isPersistent = await navigator.storage.persisted();
      } catch {}
    }
  }

  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  return {
    usageBytes,
    quotaBytes,
    formattedUsage: formatBytes(usageBytes),
    formattedQuota: formatBytes(quotaBytes),
    percentUsed: quotaBytes > 0 ? Math.round((usageBytes / quotaBytes) * 100) : 0,
    isPersistent,
  };
}

/**
 * Requests persistent storage from browser where supported (navigator.storage.persist)
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}
