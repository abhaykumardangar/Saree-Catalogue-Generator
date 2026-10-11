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
