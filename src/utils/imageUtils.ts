/**
 * Image processing utilities for mobile web:
 * - Parsing serial & colour from filename
 * - Canvas resizing (max 1600px long edge for main image, max 300px for thumbnail)
 * - Sequential memory-safe processing
 */

export interface ParsedFilename {
  serial: string;
  colour: string;
}

/**
 * Guess serial and colour from filename.
 * Rules:
 * - Remove extension
 * - Treat _ and - as spaces
 * - Trim
 * - Remove trailing copy markers like "(2)", "- copy", "copy"
 * - Serial = first token (digits)
 * - Colour = the rest, kept exactly as written (preserve case and spelling)
 * - If guess fails, return empty strings
 */
export function parseFilename(filename: string): ParsedFilename {
  // 1. Remove extension (.jpg, .png, etc.)
  let clean = filename.replace(/\.[^/.]+$/, '');

  // 2. Remove trailing copy markers like "(2)", "(3)", "copy", "- copy", "_copy"
  clean = clean.replace(/\s*\(?\b(?:copy|\d+)\)?\s*$/i, '');

  // 3. Treat _ and - as spaces
  clean = clean.replace(/[_-]+/g, ' ');

  // 4. Normalize multiple whitespace to single space, and trim
  clean = clean.replace(/\s+/g, ' ').trim();

  // 5. Serial = first token of digits; Colour = everything after
  const match = clean.match(/^(\d+)\s*(.*)$/);
  if (match) {
    return {
      serial: match[1],
      colour: match[2].trim(),
    };
  }

  // Guess failed
  return {
    serial: '',
    colour: '',
  };
}

/**
 * Normalizes serial and colour for duplicate comparison (ignoring case & extra spaces).
 */
export function normalizeKey(serial: string, colour: string): string {
  const normSerial = serial.trim().toLowerCase();
  const normColour = colour.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${normSerial}:::${normColour}`;
}

/**
 * Resizes an image file/blob to a max long edge with specified JPEG quality.
 * Keeps the original aspect ratio without distortion.
 */
export async function resizeImageBlob(
  fileOrBlob: Blob | File,
  maxEdge: number = 1600,
  quality: number = 0.85
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(fileOrBlob);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxEdge || height > maxEdge) {
        if (width >= height) {
          height = Math.round((height * maxEdge) / width);
          width = maxEdge;
        } else {
          width = Math.round((width * maxEdge) / height);
          height = maxEdge;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Failed to get 2D canvas context'));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Canvas toBlob failed'));
          }
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image file into memory'));
    };

    img.src = objectUrl;
  });
}
