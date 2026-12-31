/**
 * Service for OCR & Vision-based stock sheet extraction.
 * Offline stub: external API and Supabase Edge Function calls are disabled.
 */
import { ExtractedStockRecord } from '../utils/excelParser';

export interface RawOcrItem {
  serial: string;
  colour: string;
  design?: string | null;
  pcs?: number | null;
  isUncertain?: boolean;
}

/**
 * Converts a File or Blob into a base64 string.
 */
export async function fileToBase64(fileOrBlob: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(fileOrBlob);
  });
}

/**
 * Disabled offline stub for stock sheet image OCR.
 * External Gemini / Edge Function connections have been removed.
 */
export async function extractStockFromImage(
  _fileOrBlob: File | Blob
): Promise<ExtractedStockRecord[]> {
  throw new Error(
    'Image OCR is disabled offline because external API connections have been removed. Please upload an Excel/CSV or PDF stock sheet instead.'
  );
}
