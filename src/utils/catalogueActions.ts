import { GeneratedCatalogue } from '../storage';
import { createZipBlob } from './zipGenerator';

/**
 * Triggers a browser download for a Blob or URL.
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
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Downloads a single catalogue image as JPEG.
 */
export async function downloadSingleCatalogue(imageUrl: string, serial: string): Promise<void> {
  const filename = `D.No_${serial.trim()}.jpg`;
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    triggerFileDownload(blob, filename);
  } catch (err) {
    console.warn('Direct blob download failed, falling back to URL download:', err);
    triggerFileDownload(imageUrl, filename);
  }
}

/**
 * Downloads all generated catalogues as a ZIP archive.
 */
export async function downloadAllCataloguesAsZip(
  catalogues: GeneratedCatalogue[],
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  if (catalogues.length === 0) return;

  const validCatalogues = catalogues.filter((c) => c.imageUrl);
  const files: { name: string; data: Blob }[] = [];

  for (let i = 0; i < validCatalogues.length; i++) {
    const item = validCatalogues[i];
    if (onProgress) onProgress(i + 1, validCatalogues.length);

    try {
      const res = await fetch(item.imageUrl!);
      if (!res.ok) continue;
      const blob = await res.blob();
      files.push({
        name: `D.No_${item.serial.trim()}.jpg`,
        data: blob,
      });
    } catch (err) {
      console.warn(`Failed to fetch catalogue image for serial ${item.serial}:`, err);
    }
  }

  if (files.length === 0) {
    throw new Error('No catalogue image files could be retrieved for ZIP generation.');
  }

  const zipBlob = await createZipBlob(files);
  const timestamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(zipBlob, `Saree_Catalogues_${timestamp}.zip`);
}

/**
 * Shares a catalogue card using Web Share API with download fallback.
 */
export async function shareCatalogueImage(
  imageUrl: string,
  serial: string
): Promise<{ shared: boolean; method: 'web_share' | 'download_fallback' }> {
  const filename = `D.No_${serial.trim()}.jpg`;

  try {
    const res = await fetch(imageUrl);
    if (res.ok) {
      const blob = await res.blob();
      const file = new File([blob], filename, { type: 'image/jpeg' });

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
  await downloadSingleCatalogue(imageUrl, serial);
  return { shared: true, method: 'download_fallback' };
}
