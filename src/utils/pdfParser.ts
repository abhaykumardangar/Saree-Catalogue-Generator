/**
 * Utility for parsing text-based PDF documents and rendering scanned PDF pages.
 * Uses pdfjs-dist with browser worker setup.
 */
import * as pdfjsLib from 'pdfjs-dist';
import { parseCombinedSerialColour, ColumnMapping, ExtractedStockRecord } from './excelParser';

// Configure pdfjs worker for Vite browser environment
if (typeof window !== 'undefined') {
  // Use Vite worker bundling or fallback to reliable CDN matching pdfjs-dist version
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.js',
      import.meta.url
    ).toString();
  } catch (e) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }
}

export interface PdfTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
}

export interface PdfLine {
  y: number;
  pageNum: number;
  items: PdfTextItem[];
  lineText: string;
}

export interface PdfParseResult {
  numPages: number;
  isScanned: boolean;
  totalTextItems: number;
  detectedHeaders: string[];
  headersWithPositions: { name: string; x: number }[];
  rows: Record<string, any>[];
  totalRows: number;
  rawLines: PdfLine[];
}

/**
 * Extracts selectable text and tabular columns from a PDF file.
 */
export async function extractPdfData(file: File | ArrayBuffer): Promise<PdfParseResult> {
  const arrayBuffer = file instanceof File ? await file.arrayBuffer() : file;
  const uint8Data = new Uint8Array(arrayBuffer);

  const doc = await pdfjsLib.getDocument({
    data: uint8Data,
    useSystemFonts: true,
  }).promise;

  const numPages = doc.numPages;
  const rawLines: PdfLine[] = [];
  let totalTextItems = 0;
  let headersWithPositions: { name: string; x: number }[] = [];

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Group items by line based on vertical Y coordinate (within ~3.5 pt tolerance)
    const lineMap = new Map<number, PdfTextItem[]>();

    for (const item of textContent.items as any[]) {
      if (!item.str || item.str.trim() === '') continue;
      totalTextItems++;

      const y = Math.round(item.transform[5]);
      let lineKey: number | null = null;

      for (const existingY of lineMap.keys()) {
        if (Math.abs(existingY - y) <= 3.5) {
          lineKey = existingY;
          break;
        }
      }

      if (lineKey === null) {
        lineKey = y;
        lineMap.set(lineKey, []);
      }

      lineMap.get(lineKey)!.push({
        text: item.str.trim(),
        x: Math.round(item.transform[4]),
        y: lineKey,
        width: Math.round(item.width),
      });
    }

    // Sort lines from top to bottom (descending Y in PDF coordinates)
    const sortedYs = Array.from(lineMap.keys()).sort((a, b) => b - a);

    for (const y of sortedYs) {
      const itemsInLine = lineMap.get(y)!;
      // Sort items within line from left to right (ascending X)
      itemsInLine.sort((a, b) => a.x - b.x);

      const lineText = itemsInLine.map((i) => i.text).join(' ');

      // Detect header row if not already found
      // Look for standard stock headers like D NO, MAIN SCREEN, PEND PCS, PCS, STOCK, D NAME
      if (
        headersWithPositions.length === 0 &&
        (lineText.toUpperCase().includes('D NO') ||
          lineText.toUpperCase().includes('D. NO') ||
          lineText.toUpperCase().includes('SERIAL') ||
          lineText.toUpperCase().includes('MAIN SCREEN')) &&
        (lineText.toUpperCase().includes('PEND PCS') ||
          lineText.toUpperCase().includes('STOCK') ||
          lineText.toUpperCase().includes('PCS') ||
          lineText.toUpperCase().includes('QTY'))
      ) {
        headersWithPositions = itemsInLine.map((i) => ({
          name: i.text,
          x: i.x,
        }));
        continue; // Skip the header row itself
      }

      rawLines.push({
        y,
        pageNum,
        items: itemsInLine,
        lineText,
      });
    }
  }

  // Check if document is a scanned PDF (very low character/item count)
  const isScanned = totalTextItems < 15;

  if (isScanned) {
    return {
      numPages,
      isScanned: true,
      totalTextItems,
      detectedHeaders: [],
      headersWithPositions: [],
      rows: [],
      totalRows: 0,
      rawLines: [],
    };
  }

  // If headers were not detected in a single row, extract all distinct words from first 3 lines as candidate columns
  if (headersWithPositions.length === 0 && rawLines.length > 0) {
    // Attempt to synthesize columns from the first line or return generic columns
    const firstLine = rawLines[0];
    if (firstLine && firstLine.items.length >= 2) {
      headersWithPositions = firstLine.items.map((i) => ({
        name: i.text,
        x: i.x,
      }));
      // Remove first line from data
      rawLines.shift();
    }
  }

  // Map raw lines into tabular rows using horizontal column coordinates
  const rows: Record<string, any>[] = [];

  if (headersWithPositions.length > 0) {
    for (const line of rawLines) {
      const rowObj: Record<string, any> = {};

      for (const item of line.items) {
        // Assign item to column whose position x is closest to item.x
        let matchedCol: string | null = null;
        for (let c = 0; c < headersWithPositions.length; c++) {
          const col = headersWithPositions[c];
          const nextCol = headersWithPositions[c + 1];
          const leftBound = col.x - 20;
          const rightBound = nextCol ? nextCol.x - 10 : 9999;

          if (item.x >= leftBound && item.x < rightBound) {
            matchedCol = col.name;
            break;
          }
        }

        if (matchedCol) {
          rowObj[matchedCol] = rowObj[matchedCol]
            ? `${rowObj[matchedCol]} ${item.text}`
            : item.text;
        }
      }

      // Filter out total/subtotal rows (e.g. "TOTAL 92 31 48 171")
      const valuesJoined = Object.values(rowObj).join(' ').toUpperCase();
      if (valuesJoined.includes('TOTAL') || valuesJoined.includes('GRAND TOTAL')) {
        continue;
      }

      // Row must have at least one column with content
      if (Object.keys(rowObj).length > 0) {
        rows.push(rowObj);
      }
    }
  } else {
    // Fallback: If no headers at all, represent each line as a single 'Text' column
    for (const line of rawLines) {
      rows.push({
        'Line Text': line.lineText,
      });
    }
  }

  const detectedHeaders = headersWithPositions.map((h) => h.name);

  return {
    numPages,
    isScanned: false,
    totalTextItems,
    detectedHeaders,
    headersWithPositions,
    rows,
    totalRows: rows.length,
    rawLines,
  };
}

/**
 * Process rows extracted from PDF using the configured column mapping,
 * reusing Stage 3A duplicate grouping, conflict detection, and piece summing.
 */
export function processPdfStockRows(
  rows: Record<string, any>[],
  mapping: ColumnMapping,
  skipZeroQty: boolean = false
): ExtractedStockRecord[] {
  const groupedMap = new Map<
    string,
    {
      canonicalSerial: string;
      canonicalColour: string;
      designs: Set<string>;
      totalPcs: number;
      hasPcs: boolean;
      rawPcsList: any[];
      errors: Set<string>;
      isUncertain: boolean;
    }
  >();

  for (const row of rows) {
    let serial = '';
    let colour = '';
    let design: string | null = null;
    let pcs: number | null = null;
    let isRowUncertain = false;

    // 1. Extract Serial & Colour
    if (mapping.mode === 'combined') {
      const combinedVal = mapping.combinedCol ? String(row[mapping.combinedCol] || '').trim() : '';
      const parsed = parseCombinedSerialColour(combinedVal);
      serial = parsed.serial;
      colour = parsed.colour;
    } else {
      serial = mapping.serialCol ? String(row[mapping.serialCol] || '').trim() : '';
      colour = mapping.colourCol ? String(row[mapping.colourCol] || '').trim() : '';
    }

    // 2. Extract Design if column mapped
    if (mapping.designCol && row[mapping.designCol] !== undefined) {
      const rawDesign = String(row[mapping.designCol] || '').trim();
      if (rawDesign && !rawDesign.toUpperCase().includes('TOTAL')) {
        design = rawDesign;
      }
    }

    // 3. Extract Quantity
    if (mapping.qtyCol && row[mapping.qtyCol] !== undefined) {
      const rawQty = row[mapping.qtyCol];
      if (rawQty !== undefined && rawQty !== null && String(rawQty).trim() !== '') {
        const parsedNum = parseFloat(String(rawQty).replace(/,/g, '').trim());
        if (!isNaN(parsedNum)) {
          pcs = parsedNum;
        } else {
          isRowUncertain = true;
        }
      } else {
        pcs = null;
      }
    }

    // A valid stock combination must have both a serial number and a colour
    // Filter out non-saree notes, subtotal rows, or empty lines
    if (!serial || !colour || serial.toUpperCase() === 'TOTAL' || serial.toUpperCase() === 'DATE') {
      continue;
    }

    // Deduplication Key: canonical serial + colour
    const groupKey = `${serial.toUpperCase()}___${colour.toUpperCase()}`;

    if (!groupedMap.has(groupKey)) {
      const errorSet = new Set<string>();
      if (pcs === null) {
        errorSet.add('Missing or unreadable quantity');
      }

      groupedMap.set(groupKey, {
        canonicalSerial: serial,
        canonicalColour: colour,
        designs: design ? new Set([design]) : new Set(),
        totalPcs: pcs !== null ? pcs : 0,
        hasPcs: pcs !== null,
        rawPcsList: pcs !== null ? [pcs] : ['(missing)'],
        errors: errorSet,
        isUncertain: isRowUncertain || pcs === null,
      });
    } else {
      const existing = groupedMap.get(groupKey)!;
      if (pcs !== null) {
        existing.totalPcs += pcs;
        existing.hasPcs = true;
        existing.rawPcsList.push(pcs);
      } else {
        existing.isUncertain = true;
        existing.errors.add('Missing or uncertain quantity in duplicate row');
      }
      if (design) {
        existing.designs.add(design);
      }
    }
  }

  // Convert grouped map to ExtractedStockRecord array
  const results: ExtractedStockRecord[] = [];
  let index = 0;

  for (const [, item] of groupedMap.entries()) {
    if (skipZeroQty && item.hasPcs && item.totalPcs === 0) {
      continue;
    }

    const designList = Array.from(item.designs);
    const hasConflict = designList.length > 1;
    const finalDesign = designList.length > 0 ? designList[0] : null;

    const validationErrors = Array.from(item.errors);
    if (hasConflict) {
      validationErrors.push(`Conflicting design names: ${designList.join(' vs ')}`);
    }

    results.push({
      id: `pdf_row_${Date.now()}_${index++}`,
      serial: item.canonicalSerial,
      colour: item.canonicalColour,
      design: finalDesign,
      pcs: item.hasPcs ? item.totalPcs : (0 as any),
      originalRawPcs: item.rawPcsList.join(', '),
      hasConflict,
      conflictDesigns: hasConflict ? designList : undefined,
      validationErrors: validationErrors.length > 0 ? validationErrors : undefined,
      isValid: validationErrors.length === 0 && item.hasPcs,
    });
  }

  return results;
}

/**
 * Renders a specific page of a PDF document to an HTML Canvas Blob.
 * Used for scanned PDFs to feed into Gemini Vision OCR.
 */
export async function renderPdfPageToBlob(
  file: File | ArrayBuffer,
  pageNum: number = 1,
  scale: number = 2.0
): Promise<Blob> {
  const arrayBuffer = file instanceof File ? await file.arrayBuffer() : file;
  const uint8Data = new Uint8Array(arrayBuffer);

  const doc = await pdfjsLib.getDocument({
    data: uint8Data,
    useSystemFonts: true,
  }).promise;

  const page = await doc.getPage(pageNum);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Failed to get 2D canvas context');

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  await page.render({
    canvasContext: context,
    viewport,
  }).promise;

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to convert canvas to Blob'));
      },
      'image/jpeg',
      0.9
    );
  });
}
