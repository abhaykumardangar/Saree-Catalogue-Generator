/**
 * Photo Preloader & In-Memory Cache Manager
 * 
 * - Reuses already downloaded source photos across all catalogue cards.
 * - Enforces controlled concurrency (default max 3) to prevent overloading mobile radio & sockets.
 * - Implements automatic retry with exponential backoff for flaky cellular connections.
 * - Deduplicates simultaneous requests for the exact same image URL.
 */

// In-memory cache of loaded HTMLImageElements keyed by source URL or storage path
const imageElementCache = new Map<string, HTMLImageElement>();
// In-flight download promises to avoid duplicate simultaneous fetches for the same URL
const inFlightRequests = new Map<string, Promise<HTMLImageElement>>();

/**
 * Loads an HTMLImageElement from a URL with retry logic and timeout.
 */
export async function fetchImageWithRetry(
  url: string,
  maxRetries = 2,
  timeoutMs = 9000
): Promise<HTMLImageElement> {
  const cached = imageElementCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }

  // Deduplicate in-flight requests
  const existingPromise = inFlightRequests.get(url);
  if (existingPromise) {
    return existingPromise;
  }

  const loadPromise = (async () => {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          // Exponential backoff: 300ms, 600ms
          await new Promise((resolve) => setTimeout(resolve, 300 * Math.pow(2, attempt - 1)));
        }

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.crossOrigin = 'anonymous';

          const timer = setTimeout(() => {
            image.src = '';
            reject(new Error(`Timeout loading photo after ${timeoutMs}ms: ${url.slice(0, 50)}...`));
          }, timeoutMs);

          image.onload = () => {
            clearTimeout(timer);
            resolve(image);
          };

          image.onerror = () => {
            clearTimeout(timer);
            reject(new Error(`Network error loading photo: ${url.slice(0, 50)}...`));
          };

          image.src = url;
        });

        // Store in cache
        imageElementCache.set(url, img);
        return img;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    throw lastError || new Error(`Failed to load image after ${maxRetries + 1} attempts`);
  })();

  inFlightRequests.set(url, loadPromise);

  try {
    const result = await loadPromise;
    return result;
  } finally {
    inFlightRequests.delete(url);
  }
}

/**
 * Executes an array of async tasks with concurrency limit (p-limit pattern).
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
 * Preloads unique image URLs required for a batch of catalogue items.
 */
export async function preloadUniquePhotos(
  urls: string[],
  maxConcurrency = 3,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ loadedMap: Map<string, HTMLImageElement>; failedUrls: string[] }> {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const loadedMap = new Map<string, HTMLImageElement>();
  const failedUrls: string[] = [];

  let loadedCount = 0;
  const total = uniqueUrls.length;

  await runWithConcurrencyLimit(uniqueUrls, maxConcurrency, async (url) => {
    try {
      const img = await fetchImageWithRetry(url);
      loadedMap.set(url, img);
    } catch (err) {
      console.warn('Preload failed for photo URL:', url.slice(0, 60), err);
      failedUrls.push(url);
    } finally {
      loadedCount++;
      if (onProgress) onProgress(loadedCount, total);
    }
  });

  return { loadedMap, failedUrls };
}

/**
 * Gets a preloaded image element from cache if available.
 */
export function getCachedImageElement(url: string): HTMLImageElement | undefined {
  return imageElementCache.get(url);
}

/**
 * Releases cached image elements from memory.
 */
export function clearPhotoPreloaderCache(): void {
  imageElementCache.clear();
  inFlightRequests.clear();
}
