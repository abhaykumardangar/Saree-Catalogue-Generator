/**
 * Utility functions for Excel/CSV stock sheet reading, column mapping,
 * combined serial+colour parsing, duplicate grouping, and conflict detection.
 */
import * as XLSX from 'xlsx';

export interface ParsedSheetData {
  sheetNames: string[];
  workbook: XLSX.WorkBook;
}

export interface SheetRowData {
  headers: string[];
  rows: Record<string, any>[];
  totalRows: number;
}

export interface ColumnMapping {
  mode: 'combined' | 'separate';
  combinedCol?: string;     // e.g. "MAIN SCREEN" or "D NO"
  serialCol?: string;
  colourCol?: string;
  designCol?: string;       // e.g. "D. NAME" or "D NAME"
  qtyCol?: string;          // e.g. "PEND PCS", "STC", "DIAM", "KHOLA"
}

export interface ExtractedStockRecord {
  id: string;
  serial: string;
  colour: string;
  design: string | null;
  pcs: number;
  originalRawPcs?: string | number;
  hasConflict?: boolean;
  conflictDesigns?: string[];
  validationErrors?: string[];
  isValid: boolean;
}

/**
 * Reads an uploaded Excel (.xlsx, .xls) or CSV file using SheetJS
 */
export async function readSpreadsheetFile(file: File): Promise<ParsedSheetData> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, {
    type: 'array',
    cellDates: false,
    cellText: true,
  });

  return {
    sheetNames: workbook.SheetNames,
    workbook,
  };
}

/**
 * Extracts headers and clean row objects from a selected worksheet.
 * Note for VREPORT: columns Q onward contain duplicate summary tables.
 * We can filter out empty or duplicate header suffix columns if needed.
 */
export function extractWorksheetData(
  worksheet: XLSX.WorkSheet,
  sheetName: string
): SheetRowData {
  // Convert worksheet to 2D array of rows
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!rawData || rawData.length === 0) {
    return { headers: [], rows: [], totalRows: 0 };
  }

  // Find header row: typically row 0, or first row with at least 2 non-empty string cells
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(5, rawData.length); i++) {
    const row = rawData[i];
    const nonBlank = row.filter((c: any) => String(c).trim() !== '').length;
    if (nonBlank >= 2) {
      headerRowIndex = i;
      break;
    }
  }

  const rawHeaders: any[] = rawData[headerRowIndex] || [];
  
  // Format clean headers
  const headers: string[] = [];
  const headerColIndices: number[] = [];

  for (let c = 0; c < rawHeaders.length; c++) {
    const val = String(rawHeaders[c] || '').trim();
    
    // For VREPORT, column Q is index 16. If sheet is VREPORT and column index >= 16,
    // ignore duplicate summary table starting at Q
    if (sheetName.toUpperCase().includes('VREPORT') && c >= 16) {
      continue;
    }

    if (val !== '') {
      headers.push(val);
      headerColIndices.push(c);
    }
  }

  const rows: Record<string, any>[] = [];
  for (let r = headerRowIndex + 1; r < rawData.length; r++) {
    const rowArr = rawData[r] || [];
    // Check if entire row is empty
    const hasValues = rowArr.some((c: any) => String(c).trim() !== '');
    if (!hasValues) continue;

    const rowObj: Record<string, any> = {};
    let rowHasData = false;
    for (let h = 0; h < headers.length; h++) {
      const colIndex = headerColIndices[h];
      const cellVal = rowArr[colIndex] !== undefined ? rowArr[colIndex] : '';
      rowObj[headers[h]] = cellVal;
      if (String(cellVal).trim() !== '') {
        rowHasData = true;
      }
    }
    if (rowHasData) {
      rows.push(rowObj);
    }
  }

  return {
    headers,
    rows,
    totalRows: rows.length,
  };
}

/**
 * Splits combined serial and colour value at the FIRST space only.
 * Examples:
 *   '1807 MARUN'   -> serial: '1807', colour: 'MARUN'
 *   '5719 C GREEN' -> serial: '5719', colour: 'C GREEN'
 *   '5524 N BLUE'  -> serial: '5524', colour: 'N BLUE'
 *
 * Rules:
 *   - Store serial numbers as text.
 *   - Preserve colour names exactly as written.
 *   - Never translate, merge, autocorrect or guess colour names.
 */
export function parseCombinedSerialColour(input: string): { serial: string; colour: string } {
  if (!input) return { serial: '', colour: '' };
  const cleanInput = String(input).trim();
  if (!cleanInput) return { serial: '', colour: '' };

  const firstSpaceIndex = cleanInput.indexOf(' ');
  if (firstSpaceIndex === -1) {
    // No space found
    return {
      serial: cleanInput,
      colour: '',
    };
  }

  const serial = cleanInput.substring(0, firstSpaceIndex).trim();
  const colour = cleanInput.substring(firstSpaceIndex + 1).trim();

  return {
    serial,
    colour,
  };
}

/**
 * Groups duplicate rows by serial + colour, sums quantities, detects design conflicts,
 * and handles optional skip-zero-quantity rows.
 */
export function processAndGroupRows(
  rows: Record<string, any>[],
  mapping: ColumnMapping,
  skipZeroQty: boolean
): ExtractedStockRecord[] {
  // Map keyed by uppercase serial + "___" + uppercase colour to detect duplicates
  const groupedMap = new Map<string, {
    canonicalSerial: string;
    canonicalColour: string;
    designs: Set<string>;
    totalPcs: number;
    rawPcsList: any[];
    errors: Set<string>;
  }>();

  for (const row of rows) {
    let serial = '';
    let colour = '';
    let design: string | null = null;
    let pcs = 0;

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
      if (rawDesign) {
        design = rawDesign;
      }
    }

    // 3. Extract Quantity (pcs)
    const rawQty = mapping.qtyCol ? row[mapping.qtyCol] : 0;
    if (rawQty !== undefined && rawQty !== null && String(rawQty).trim() !== '') {
      const parsedNum = parseFloat(String(rawQty).replace(/,/g, '').trim());
      if (!isNaN(parsedNum)) {
        pcs = parsedNum;
      }
    }

    // A valid saree combination must have both a serial number and a colour name.
    // Skip invalid rows, incomplete single-word entries (e.g. "5744" missing colour) and non-saree notes (e.g. "SAMPLE")
    if (!serial || !colour) {
      continue;
    }

    // Deduplication Key: serial + colour
    // Serial stored as text, colour preserved exactly
    const groupKey = `${serial.toUpperCase()}___${colour.toUpperCase()}`;

    if (!groupedMap.has(groupKey)) {
      const errorSet = new Set<string>();
      groupedMap.set(groupKey, {
        canonicalSerial: serial,
        canonicalColour: colour,
        designs: design ? new Set([design]) : new Set(),
        totalPcs: pcs,
        rawPcsList: [rawQty],
        errors: errorSet,
      });
    } else {
      const existing = groupedMap.get(groupKey)!;
      existing.totalPcs += pcs;
      existing.rawPcsList.push(rawQty);
      if (design) {
        existing.designs.add(design);
      }
    }
  }

  // Convert map to records list
  const results: ExtractedStockRecord[] = [];
  let index = 0;

  for (const [, item] of groupedMap.entries()) {
    // 7. Skip zero-quantity rows toggle
    if (skipZeroQty && item.totalPcs === 0) {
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
      id: `stock_row_${Date.now()}_${index++}`,
      serial: item.canonicalSerial,
      colour: item.canonicalColour,
      design: finalDesign,
      pcs: item.totalPcs,
      originalRawPcs: item.rawPcsList.join(', '),
      hasConflict,
      conflictDesigns: hasConflict ? designList : undefined,
      validationErrors: validationErrors.length > 0 ? validationErrors : undefined,
      isValid: validationErrors.length === 0,
    });
  }

  return results;
}
