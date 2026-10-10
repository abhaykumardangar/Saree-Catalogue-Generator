/**
 * Service for OCR & Vision-based stock sheet extraction using Google Gemini API.
 * Supports direct client execution (via VITE_GEMINI_API_KEY) and Supabase Edge Function.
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

  // 2. Check if a Supabase Edge Function is configured first (secure backend)
  let usedEdgeFunction = false;
  try {
    const { data: edgeData, error: edgeError } = await supabase.functions.invoke(
      'extract-stock-sheet',
      {
        body: { imageBase64: base64Data, mimeType },
      }
    );

    if (!edgeError && edgeData && Array.isArray(edgeData.items)) {
      rawItems = edgeData.items;
      usedEdgeFunction = true;
    }
  } catch {
    // Edge function not yet deployed or failed, fallback to client API key
  }

  // 3. Fallback to client Gemini API key ONLY in local development
  if (!usedEdgeFunction) {
    if (import.meta.env.PROD) {
      throw new Error(
        'In production, OCR processing must use the secure Supabase Edge Function ("extract-stock-sheet") with server-side secrets. Direct client-side Gemini API execution is restricted for security.'
      );
    }

    const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'Gemini API key is not configured for local development. Please add VITE_GEMINI_API_KEY to your .env file or deploy the "extract-stock-sheet" Supabase Edge Function for secure production processing.'
      );
    }

    const prompt = `You are an expert OCR inventory extractor for saree and textile printed stock sheets.
Extract every stock inventory item from this printed sheet image.
Rules:
1. Preserve serial numbers as text.
2. If serial and colour are together, split at the FIRST space only (e.g., "1807 MARUN" -> serial "1807", colour "MARUN").
3. Preserve colour names EXACTLY as written (e.g. "C GREEN", "N BLUE", "B GREEN", "B. Green", "MARUN", "RAMA", "WINE"). Never merge, translate or autocorrect colour names.
4. Extract design name if printed on the sheet; otherwise return null.
5. Extract quantity in pieces (PCS) if printed. If unreadable, blurry or missing, return null. Never guess or assume zero.
6. Set "isUncertain" to true if any text in this row is faint, ambiguous, handwritten, or partially cropped.

Return ONLY a valid JSON array of objects conforming to:
[
  {
    "serial": "1807",
    "colour": "MARUN",
    "design": "SURYA",
    "pcs": 61,
    "isUncertain": false
  }
]`;

    // Use active flash model
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`;

    const requestBody = {
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: mimeType,
                data: base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: {
        response_mime_type: 'application/json',
        temperature: 0.1,
      },
    };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errText = await response.text();
      let msg = `Gemini OCR request failed (status ${response.status})`;
      try {
        const parsedErr = JSON.parse(errText);
        if (parsedErr.error?.message) {
          msg = parsedErr.error.message;
        }
      } catch {}
      throw new Error(msg);
    }

    const resJson = await response.json();
    const candidateText = resJson.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!candidateText) {
      throw new Error('Gemini API did not return any text for this image');
    }

    try {
      rawItems = JSON.parse(candidateText);
    } catch {
      throw new Error('Failed to parse Gemini OCR JSON response');
    }
  }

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
