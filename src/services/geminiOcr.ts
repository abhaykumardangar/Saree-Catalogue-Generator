/**
 * Service for OCR & Vision-based stock sheet extraction using Google Gemini API.
 * Securely delegated to Supabase Edge Function ("extract-stock-sheet") with server-side secrets.
 */
import { supabase } from '../lib/supabase';
import { parseCombinedSerialColour, ExtractedStockRecord } from '../utils/excelParser';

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
 * Extracts stock sheet records from a printed photo or scanned image using Gemini Vision.
 */
export async function extractStockFromImage(
  fileOrBlob: File | Blob
): Promise<ExtractedStockRecord[]> {
  // 1. Convert image to base64
  const base64Data = await fileToBase64(fileOrBlob);
  const mimeType = fileOrBlob.type || 'image/jpeg';

  let rawItems: RawOcrItem[] = [];

  // 2. Invoke secure Supabase Edge Function with server-side secrets
  const { data: edgeData, error: edgeError } = await supabase.functions.invoke(
    'extract-stock-sheet',
    {
      body: { imageBase64: base64Data, mimeType },
    }
  );

  if (edgeError || !edgeData || !Array.isArray(edgeData.items)) {
    const errorMsg =
      edgeData?.error ||
      edgeError?.message ||
      'Failed to extract stock sheet with AI OCR. Please ensure you are signed in and the image is clear.';
    throw new Error(errorMsg);
  }

  rawItems = edgeData.items;

  // 4. Data Rules & Grouping
  // Read complete document before grouping records
  // Group duplicate serial + colour records and sum quantities only when quantity values are understood
  const groupedMap = new Map<
    string,
    {
      canonicalSerial: string;
      canonicalColour: string;
      designs: Set<string>;
      totalPcs: number;
      hasNumericPcs: boolean;
      rawPcsList: any[];
      errors: Set<string>;
      isUncertain: boolean;
    }
  >();

  for (const item of rawItems) {
    let rawSerial = String(item.serial || '').trim();
    let rawColour = String(item.colour || '').trim();

    // If combined serial + colour occurred in item.serial, split at first space only
    if (rawSerial.includes(' ') && !rawColour) {
      const parsed = parseCombinedSerialColour(rawSerial);
      rawSerial = parsed.serial;
      rawColour = parsed.colour;
    }

    // Preserve exact colour names as written. Never merge, translate or autocorrect
    const serial = rawSerial;
    const colour = rawColour;
    const design = item.design ? String(item.design).trim() : null;

    let pcs: number | null = null;
    let isRowUncertain = Boolean(item.isUncertain);

    if (item.pcs !== undefined && item.pcs !== null && String(item.pcs).trim() !== '') {
      const parsedNum = parseFloat(String(item.pcs).replace(/,/g, '').trim());
      if (!isNaN(parsedNum)) {
        pcs = parsedNum;
      } else {
        isRowUncertain = true;
      }
    } else {
      pcs = null;
    }

    // Ignore completely empty rows
    if (!serial && !colour) {
      continue;
    }

    // Deduplication Key: serial + colour
    const groupKey = `${serial.toUpperCase()}___${colour.toUpperCase()}`;

    if (!groupedMap.has(groupKey)) {
      const errorSet = new Set<string>();
      if (!serial) errorSet.add('Missing serial number');
      if (!colour) errorSet.add('Missing colour');
      if (pcs === null) errorSet.add('Quantity unreadable or missing');
      if (isRowUncertain) errorSet.add('Uncertain or blurry image values');

      groupedMap.set(groupKey, {
        canonicalSerial: serial,
        canonicalColour: colour,
        designs: design ? new Set([design]) : new Set(),
        totalPcs: pcs !== null ? pcs : 0,
        hasNumericPcs: pcs !== null,
        rawPcsList: pcs !== null ? [pcs] : ['(missing)'],
        errors: errorSet,
        isUncertain: isRowUncertain || pcs === null,
      });
    } else {
      const existing = groupedMap.get(groupKey)!;
      if (pcs !== null && existing.hasNumericPcs) {
        existing.totalPcs += pcs;
        existing.rawPcsList.push(pcs);
      } else {
        existing.hasNumericPcs = false;
        existing.isUncertain = true;
        existing.errors.add('Conflicting or uncertain quantities across duplicates');
      }
      if (design) {
        existing.designs.add(design);
      }
      if (isRowUncertain) {
        existing.isUncertain = true;
        existing.errors.add('Uncertain values in duplicate row');
      }
    }
  }

  // Convert to ExtractedStockRecord array
  const results: ExtractedStockRecord[] = [];
  let index = 0;

  for (const [, item] of groupedMap.entries()) {
    const designList = Array.from(item.designs);
    const hasConflict = designList.length > 1;
    const finalDesign = designList.length > 0 ? designList[0] : null;

    const validationErrors = Array.from(item.errors);
    if (hasConflict) {
      validationErrors.push(`Conflicting design names: ${designList.join(' vs ')}`);
    }

    results.push({
      id: `ocr_row_${Date.now()}_${index++}`,
      serial: item.canonicalSerial,
      colour: item.canonicalColour,
      design: finalDesign,
      pcs: item.hasNumericPcs ? item.totalPcs : (0 as any),
      originalRawPcs: item.rawPcsList.join(', '),
      hasConflict: hasConflict || item.isUncertain,
      conflictDesigns: hasConflict ? designList : undefined,
      validationErrors: validationErrors.length > 0 ? validationErrors : undefined,
      isValid: validationErrors.length === 0 && Boolean(item.canonicalSerial) && Boolean(item.canonicalColour),
    });
  }

  return results;
}
