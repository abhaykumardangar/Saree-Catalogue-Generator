/**
 * Photo Preloader & Device Cache Integration
 * 
 * - Keys and caches source photos on device by storage_path, not signed URL.
 * - Enforces controlled concurrency (default max 3, up to 4) to protect mobile resources.
 * - Deduplicates simultaneous requests for the same photo.
 * - Releases memory and object URLs cleanly.
 */

import { fetchAndCachePhoto, getCachedPhotoBlob } from '../storage/photoCache';

export interface PreloadPhotoTarget {
  storagePath?: string;
  url: string;
}

// In-memory cache of loaded HTMLImageElements
const imageElementCache = new Map<string, HTMLImageElement>();
const createdObjectUrls = new Set<string>();
const inFlightRequests = new Map<string, Promise<HTMLImageElement>>();

/**
 * Loads an HTMLImageElement using device cache (by storage_path) and network fallback.
 */
export async function fetchImageWithDeviceCache(
  target: PreloadPhotoTarget | string,
  maxRetries = 2,
  timeoutMs = 12000
): Promise<HTMLImageElement> {
  const storagePath = typeof target === 'string' ? '' : target.storagePath || '';
  const url = typeof target === 'string' ? target : target.url;
  const cacheKey = storagePath || url;

  const cached = imageElementCache.get(cacheKey);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }

  const existingPromise = inFlightRequests.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const loadPromise = (async () => {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          await new Promise((resolve) => setTimeout(resolve, 300 * Math.pow(2, attempt - 1)));
        }

        let blob: Blob | null = null;
        if (storagePath) {
          blob = await getCachedPhotoBlob(storagePath);
        }

        if (!blob) {
          blob = await fetchAndCachePhoto(storagePath, url);
        }

        const objectUrl = URL.createObjectURL(blob);
        createdObjectUrls.add(objectUrl);

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.crossOrigin = 'anonymous';

          const timer = setTimeout(() => {
            image.src = '';
            URL.revokeObjectURL(objectUrl);
            createdObjectUrls.delete(objectUrl);
            reject(new Error(`Timeout loading photo after ${timeoutMs}ms`));
          }, timeoutMs);

          image.onload = () => {
            clearTimeout(timer);
            resolve(image);
          };

          image.onerror = () => {
            clearTimeout(timer);
            URL.revokeObjectURL(objectUrl);
            createdObjectUrls.delete(objectUrl);
            reject(new Error(`Network/decode error loading photo`));
          };

          image.src = objectUrl;
        });

        imageElementCache.set(cacheKey, img);
        if (url && url !== cacheKey) {
          imageElementCache.set(url, img);
        }
        return img;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    throw lastError || new Error(`Failed to load image after ${maxRetries + 1} attempts`);
  })();

  inFlightRequests.set(cacheKey, loadPromise);

  try {
    return await loadPromise;
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}

/**
 * Concurrency limiter (p-limit pattern, default limit 3, max 4).
 */
export async function runWithConcurrencyLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  });

  await Promise.all(workers);
  return results;
}

/**
 * Preloads unique photos required for catalogue generation using device cache by storage path.
 */
export async function preloadUniquePhotos(
  targets: (PreloadPhotoTarget | string)[],
  maxConcurrency = 3,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ loadedMap: Map<string, HTMLImageElement>; failedKeys: string[] }> {
  // Normalize & deduplicate targets
  const uniqueTargetsMap = new Map<string, PreloadPhotoTarget>();
  for (const t of targets) {
    if (!t) continue;
    const target: PreloadPhotoTarget = typeof t === 'string' ? { url: t } : t;
    const key = target.storagePath || target.url;
    if (key && !uniqueTargetsMap.has(key)) {
      uniqueTargetsMap.set(key, target);
    }
  }

  const uniqueTargets = Array.from(uniqueTargetsMap.values());
  const loadedMap = new Map<string, HTMLImageElement>();
  const failedKeys: string[] = [];

  let loadedCount = 0;
  const total = uniqueTargets.length;

  await runWithConcurrencyLimit(uniqueTargets, Math.min(4, maxConcurrency), async (target) => {
    const key = target.storagePath || target.url;
    try {
      const img = await fetchImageWithDeviceCache(target);
      loadedMap.set(key, img);
      if (target.url) loadedMap.set(target.url, img);
      if (target.storagePath) loadedMap.set(target.storagePath, img);
    } catch (err) {
      console.warn('Preload failed for photo:', key.slice(0, 50), err);
      failedKeys.push(key);
    } finally {
      loadedCount++;
      if (onProgress) onProgress(loadedCount, total);
    }
  });

  return { loadedMap, failedKeys };
}

/**
 * Gets a preloaded image element from cache.
 */
export function getCachedImageElement(key: string): HTMLImageElement | undefined {
  return imageElementCache.get(key);
}

/**
 * Releases cached image elements and object URLs from memory.
 */
export function clearPhotoPreloaderCache(): void {
  // Release image references
  imageElementCache.forEach((img) => {
    try {
      img.src = '';
    } catch {}
  });
  imageElementCache.clear();
  inFlightRequests.clear();

  // Revoke created object URLs
  createdObjectUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  });
  createdObjectUrls.clear();
}
