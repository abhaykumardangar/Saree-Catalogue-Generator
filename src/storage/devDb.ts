import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { StoredImage, ExtractedRowItem, GeneratedCatalogue, ColumnMappingConfig } from './index';

interface DevSareeDB extends DBSchema {
  images: {
    key: string;
    value: StoredImage;
    indexes: { 'by-owner': string };
  };
  extracted_rows: {
    key: string;
    value: ExtractedRowItem;
    indexes: { 'by-owner': string };
  };
  catalogues: {
    key: string;
    value: GeneratedCatalogue;
    indexes: { 'by-owner': string };
  };
  sheet_mappings: {
    key: string;
    value: ColumnMappingConfig & { id: string };
    indexes: { 'by-owner': string };
  };
}

const DEV_DB_NAME = 'saree_dev_bypass_db';
const DEV_DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<DevSareeDB>> | null = null;

function getDevDB(): Promise<IDBPDatabase<DevSareeDB>> {
  if (!dbPromise) {
    dbPromise = openDB<DevSareeDB>(DEV_DB_NAME, DEV_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('images')) {
          const s = db.createObjectStore('images', { keyPath: 'id' });
          s.createIndex('by-owner', 'ownerId');
        }
        if (!db.objectStoreNames.contains('extracted_rows')) {
          const s = db.createObjectStore('extracted_rows', { keyPath: 'id' });
          s.createIndex('by-owner', 'ownerId');
        }
        if (!db.objectStoreNames.contains('catalogues')) {
          const s = db.createObjectStore('catalogues', { keyPath: 'id' });
          s.createIndex('by-owner', 'ownerId');
        }
        if (!db.objectStoreNames.contains('sheet_mappings')) {
          const s = db.createObjectStore('sheet_mappings', { keyPath: 'id' });
          s.createIndex('by-owner', 'ownerId');
        }
      },
    });
  }
  return dbPromise;
}

// Generate colored sample saree photo blob for test seed
function createSampleBlob(text: string, hexColor: string): Promise<Blob> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 800;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve(new Blob(['dummy'], { type: 'image/jpeg' }));
      return;
    }

    ctx.fillStyle = hexColor;
    ctx.fillRect(0, 0, 600, 800);

    // Decorative saree border
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 14;
    ctx.strokeRect(20, 20, 560, 760);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 300, 380);

    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.fillText('Sample Test Saree', 300, 430);

    canvas.toBlob((b) => resolve(b || new Blob()), 'image/jpeg', 0.85);
  });
}

/**
 * Seed initial sample datasets for the 3 developer profiles if empty
 */
export async function seedDevProfileIfEmpty(devUserId: string): Promise<void> {
  const db = await getDevDB();
  const existing = await db.getAllFromIndex('images', 'by-owner', devUserId);
  if (existing.length > 0) return;

  if (devUserId === 'dev-user-1') {
    // Developer 1 Dataset (Serial 5524)
    const b1 = await createSampleBlob('5524 - N BLUE', '#1e3a8a');
    const b2 = await createSampleBlob('5524 - B GREEN', '#065f46');

    await devAddImage({
      serial: '5524',
      colour: 'N BLUE',
      design_name: 'SD JAI HO',
      blob: b1,
      thumbnailBlob: b1,
    }, devUserId);

    await devAddImage({
      serial: '5524',
      colour: 'B GREEN',
      design_name: 'SD JAI HO',
      blob: b2,
      thumbnailBlob: b2,
    }, devUserId);
  } else if (devUserId === 'dev-user-2') {
    // Developer 2 Dataset (Serial 1901)
    const b1 = await createSampleBlob('1901 - RED', '#991b1b');
    const b2 = await createSampleBlob('1901 - MARUN', '#701a75');
    const b3 = await createSampleBlob('1901 - RAMA', '#0f766e');

    await devAddImage({
      serial: '1901',
      colour: 'RED',
      design_name: 'SL PEDDI',
      blob: b1,
      thumbnailBlob: b1,
    }, devUserId);

    await devAddImage({
      serial: '1901',
      colour: 'MARUN',
      design_name: 'SL PEDDI',
      blob: b2,
      thumbnailBlob: b2,
    }, devUserId);

    await devAddImage({
      serial: '1901',
      colour: 'RAMA',
      design_name: 'SL PEDDI',
      blob: b3,
      thumbnailBlob: b3,
    }, devUserId);
  } else if (devUserId === 'dev-user-3') {
    // Developer 3 Dataset (Serial 5717)
    const b1 = await createSampleBlob('5717 - C GREEN', '#15803d');
    const b2 = await createSampleBlob('5717 - PICH', '#ea580c');

    await devAddImage({
      serial: '5717',
      colour: 'C GREEN',
      design_name: 'SD ZIG ZAG',
      blob: b1,
      thumbnailBlob: b1,
    }, devUserId);

    await devAddImage({
      serial: '5717',
      colour: 'PICH',
      design_name: 'SD ZIG ZAG',
      blob: b2,
      thumbnailBlob: b2,
    }, devUserId);
  }
}

export async function devListImages(ownerId: string): Promise<StoredImage[]> {
  const db = await getDevDB();
  const all = await db.getAllFromIndex('images', 'by-owner', ownerId);
  return all.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function devAddImage(
  data: {
    serial: string;
    colour: string;
    design_name?: string | null;
    blob: Blob;
    thumbnailBlob?: Blob;
  },
  ownerId: string
): Promise<StoredImage> {
  const db = await getDevDB();
  const id = `dev_img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const record: StoredImage = {
    id,
    ownerId,
    serial: data.serial.trim(),
    colour: data.colour.trim(),
    design_name: data.design_name?.trim() || null,
    storage_path: `dev/${ownerId}/${id}.jpg`,
    blob: data.blob,
    thumbnailBlob: data.thumbnailBlob || data.blob,
    created_at: new Date().toISOString(),
  };

  await db.put('images', record);
  return record;
}

export async function devUpdateImage(
  id: string,
  updates: Partial<Pick<StoredImage, 'serial' | 'colour' | 'design_name' | 'blob' | 'thumbnailBlob'>>,
  ownerId: string
): Promise<StoredImage> {
  const db = await getDevDB();
  const existing = await db.get('images', id);
  if (!existing || existing.ownerId !== ownerId) {
    throw new Error('Image not found or access denied in dev profile');
  }

  const updated: StoredImage = {
    ...existing,
    ...updates,
    serial: updates.serial !== undefined ? updates.serial.trim() : existing.serial,
    colour: updates.colour !== undefined ? updates.colour.trim() : existing.colour,
    design_name: updates.design_name !== undefined ? updates.design_name?.trim() || null : existing.design_name,
  };

  await db.put('images', updated);
  return updated;
}

export async function devDeleteImage(id: string, ownerId: string): Promise<void> {
  const db = await getDevDB();
  const existing = await db.get('images', id);
  if (existing && existing.ownerId === ownerId) {
    await db.delete('images', id);
  }
}

export async function devSaveExtractedRows(
  rows: Omit<ExtractedRowItem, 'ownerId'>[],
  ownerId: string
): Promise<void> {
  const db = await getDevDB();
  const tx = db.transaction('extracted_rows', 'readwrite');
  const existing = await tx.store.index('by-owner').getAll(ownerId);
  for (const item of existing) {
    await tx.store.delete(item.id);
  }

  for (const row of rows) {
    await tx.store.put({
      ...row,
      ownerId,
    });
  }
  await tx.done;
}

export async function devGetExtractedRows(ownerId: string): Promise<ExtractedRowItem[]> {
  const db = await getDevDB();
  return db.getAllFromIndex('extracted_rows', 'by-owner', ownerId);
}

export async function devSaveGeneratedCatalogues(
  catalogues: { serial: string; blob: Blob }[],
  ownerId: string
): Promise<void> {
  const db = await getDevDB();
  const tx = db.transaction('catalogues', 'readwrite');
  for (const item of catalogues) {
    const id = `dev_cat_${ownerId}_${item.serial}`;
    await tx.store.put({
      id,
      ownerId,
      serial: item.serial,
      storage_path: `dev/${ownerId}/catalogues/${item.serial}.jpg`,
      blob: item.blob,
      created_at: new Date().toISOString(),
    });
  }
  await tx.done;
}

export async function devGetGeneratedCatalogues(ownerId: string): Promise<GeneratedCatalogue[]> {
  const db = await getDevDB();
  return db.getAllFromIndex('catalogues', 'by-owner', ownerId);
}

export async function devClearAllStockData(ownerId: string): Promise<void> {
  const db = await getDevDB();
  const tx = db.transaction(['extracted_rows', 'catalogues'], 'readwrite');
  const rows = await tx.objectStore('extracted_rows').index('by-owner').getAll(ownerId);
  for (const r of rows) {
    await tx.objectStore('extracted_rows').delete(r.id);
  }
  const cats = await tx.objectStore('catalogues').index('by-owner').getAll(ownerId);
  for (const c of cats) {
    await tx.objectStore('catalogues').delete(c.id);
  }
  await tx.done;
}

export async function devClearAllData(ownerId: string): Promise<void> {
  const db = await getDevDB();
  const tx = db.transaction(['images', 'extracted_rows', 'catalogues', 'sheet_mappings'], 'readwrite');
  const imgs = await tx.objectStore('images').index('by-owner').getAll(ownerId);
  for (const i of imgs) await tx.objectStore('images').delete(i.id);
  const rows = await tx.objectStore('extracted_rows').index('by-owner').getAll(ownerId);
  for (const r of rows) await tx.objectStore('extracted_rows').delete(r.id);
  const cats = await tx.objectStore('catalogues').index('by-owner').getAll(ownerId);
  for (const c of cats) await tx.objectStore('catalogues').delete(c.id);
  const maps = await tx.objectStore('sheet_mappings').index('by-owner').getAll(ownerId);
  for (const m of maps) await tx.objectStore('sheet_mappings').delete(m.id);
  await tx.done;
}
