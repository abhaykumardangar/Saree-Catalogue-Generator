import { GeneratedCatalogue, BUCKET_NAME } from '../storage';
import { supabase } from '../lib/supabase';
import { createZipBlob } from './zipGenerator';

/**
 * Triggers a browser download for a Blob or URL.
 * 
 * SAFETY MANDATE:
 * - The object URL is held in memory for 60 seconds to ensure the browser
 *   completely finishes writing the file stream to disk before revocation.
 * - This only cleans up browser memory and NEVER deletes, modifies, or affects
 *   any database records or Supabase storage objects.
 */
export function triggerFileDownload(blobOrUrl: Blob | string, filename: string): void {
  const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  if (typeof blobOrUrl !== 'string') {
    // Retain object URL for 60 seconds so large downloads finish streaming
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }, 60000);
  }
}

/**
 * Sanitizes a serial number for safe, cross-platform filesystem filenames.
 */
function sanitizeFilenameSerial(serial: string): string {
  return serial.trim().replace(/[\\/:*?"<>|]/g, '_') || 'Catalogue';
}

/**
 * Downloads a single catalogue image as JPEG with a safe, valid filename.
 */
export async function downloadSingleCatalogue(
  imageUrlOrBlob: string | Blob,
  serial: string,
  storagePath?: string
): Promise<void> {
  const safeSerial = sanitizeFilenameSerial(serial);
  const filename = `D.No_${safeSerial}.jpg`;

  if (imageUrlOrBlob instanceof Blob) {
    triggerFileDownload(imageUrlOrBlob, filename);
    return;
  }

  try {
    const res = await fetch(imageUrlOrBlob);
    if (res.ok) {
      const blob = await res.blob();
      triggerFileDownload(blob, filename);
      return;
    }
  } catch (err) {
    console.warn(`URL fetch failed for serial ${serial}, attempting Supabase storage download:`, err);
  }

  // Fallback: download directly from Supabase Storage if storagePath is provided
  if (storagePath) {
    try {
      const { data: storageBlob, error } = await supabase.storage
        .from(BUCKET_NAME)
        .download(storagePath);
      if (!error && storageBlob) {
        triggerFileDownload(storageBlob, filename);
        return;
      }
    } catch (storageErr) {
      console.warn('Storage direct download fallback failed:', storageErr);
    }
  }

  // Final fallback: trigger URL navigation
  triggerFileDownload(imageUrlOrBlob, filename);
}

/**
 * Downloads all generated catalogues as a ZIP archive.
 * 
 * SAFETY & INTEGRITY MANDATES:
 * 1. Guarantees 100% unique filenames within the ZIP archive (handling duplicate serials).
 * 2. Employs Supabase storage fallback if a signed image URL has expired or fails.
 * 3. Never deletes, moves, overwrites, or modifies original catalogue files in Supabase.
 * 4. Passes each catalogue's real generation date so ZIP entries and extracted files have valid timestamps.
 */
export async function downloadAllCataloguesAsZip(
  catalogues: GeneratedCatalogue[],
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  if (catalogues.length === 0) return;

  const PART_SIZE = 50;
  const totalParts = Math.ceil(catalogues.length / PART_SIZE);
  const timestamp = new Date().toISOString().slice(0, 10);
  let totalSaved = 0;

  for (let partIndex = 0; partIndex < totalParts; partIndex++) {
    const partItems = catalogues.slice(partIndex * PART_SIZE, (partIndex + 1) * PART_SIZE);
    let files: { name: string; data: Blob; date?: Date }[] = [];
    const usedFilenames = new Set<string>();

    // Helper to ensure duplicate serial numbers extract safely to distinct files
    const getUniqueZipFilename = (serial: string): string => {
      const baseClean = sanitizeFilenameSerial(serial);
      let candidate = `D.No_${baseClean}.jpg`;
      let counter = 2;
      while (usedFilenames.has(candidate.toLowerCase())) {
        candidate = `D.No_${baseClean}_${counter}.jpg`;
        counter++;
      }
      usedFilenames.add(candidate.toLowerCase());
      return candidate;
    };

    for (let i = 0; i < partItems.length; i++) {
      const item = partItems[i];
      const overallIndex = partIndex * PART_SIZE + i + 1;
      if (onProgress) onProgress(overallIndex, catalogues.length);

      let imageBlob: Blob | null = null;

      // 0. Use local memory/cached blob directly if available (zero-network instant ZIP)
      if (item.blob) {
        imageBlob = item.blob;
      } else if (item.imageUrl) {
        // 1. Try fetching from signed imageUrl
        try {
          const res = await fetch(item.imageUrl);
          if (res.ok) {
            imageBlob = await res.blob();
          }
        } catch (fetchErr) {
          console.warn(`Direct fetch failed for catalogue ${item.serial}:`, fetchErr);
        }
      }

      // 2. Fallback: Download directly from Supabase Storage if imageUrl was absent or failed
      if (!imageBlob && item.storage_path) {
        try {
          const { data: storageData, error: storageErr } = await supabase.storage
            .from(BUCKET_NAME)
            .download(item.storage_path);
          if (!storageErr && storageData) {
            imageBlob = storageData;
          }
        } catch (storageErr) {
          console.warn(`Storage download fallback failed for ${item.serial}:`, storageErr);
        }
      }

      if (imageBlob) {
        const entryDate = item.created_at ? new Date(item.created_at) : new Date();
        files.push({
          name: getUniqueZipFilename(item.serial),
          data: imageBlob,
          date: isNaN(entryDate.getTime()) ? new Date() : entryDate,
        });
      } else {
        console.warn(`Could not retrieve image data for catalogue serial ${item.serial}`);
      }
    }

    if (files.length > 0) {
      totalSaved += files.length;
      // Build single ZIP archive in memory
      const zipBlob = await createZipBlob(files);
      const partFilename = totalParts > 1
        ? `Saree_Catalogues_${timestamp}_part-${partIndex + 1}.zip`
        : `Saree_Catalogues_${timestamp}.zip`;

      triggerFileDownload(zipBlob, partFilename);

      // MANDATE: Never hold more than one archive in memory; release part memory immediately
      files = [];

      // Inter-part delay so browser can complete trigger & release memory
      if (partIndex < totalParts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
    }
  }

  if (totalSaved === 0) {
    throw new Error('No catalogue image files could be retrieved for ZIP generation.');
  }
}

/**
 * Shares a catalogue card using Web Share API with download fallback.
 */
export async function shareCatalogueImage(
  imageUrlOrBlob: string | Blob,
  serial: string,
  storagePath?: string
): Promise<{ shared: boolean; method: 'web_share' | 'download_fallback' }> {
  const safeSerial = sanitizeFilenameSerial(serial);
  const filename = `D.No_${safeSerial}.jpg`;

  try {
    let blob: Blob | null = imageUrlOrBlob instanceof Blob ? imageUrlOrBlob : null;

    if (!blob && typeof imageUrlOrBlob === 'string') {
      const res = await fetch(imageUrlOrBlob);
      if (res.ok) {
        blob = await res.blob();
      }
    }

    if (blob) {
      const file = new File([blob], filename, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });

      if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Saree Catalogue D.No:- ${serial}`,
          text: `D.No:- ${serial}`,
        });
        return { shared: true, method: 'web_share' };
      }
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      // User tapped cancel in share sheet
      return { shared: true, method: 'web_share' };
    }
    console.warn('Web Share failed, using download fallback:', err);
  }

  // Fallback: trigger download
  await downloadSingleCatalogue(imageUrlOrBlob, serial, storagePath);
  return { shared: true, method: 'download_fallback' };
}
