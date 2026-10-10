/**
 * Stock-to-Image Matching Utility (Stage 4)
 * Matches user's private stock rows with the global shared image library.
 */
import { StoredImage, ExtractedRowItem } from '../storage';

export interface MatchedStockRow {
  id: string;
  serial: string;
  colour: string; // Original colour label preserved exactly as written
  design: string | null;
  pcs: string | null;
  matchedImage: StoredImage | null;
  isMatched: boolean;
}

export interface SerialMatchGroup {
  serial: string;
  designName: string | null;
  totalPcs: number;
  items: MatchedStockRow[];
  matchedCount: number;
  missingCount: number;
  isFullyMatched: boolean;
}

export interface MatchingSummary {
  totalRows: number;
  totalPieces: number;
  matchedRowsCount: number;
  missingRowsCount: number;
  totalSerialsCount: number;
  fullyMatchedSerialsCount: number;
  groups: SerialMatchGroup[];
}

/**
 * Normalizes colour ONLY for comparison:
 * - Trims surrounding whitespace
 * - Converts to lowercase
 * - Collapses consecutive spaces into a single space
 * NEVER translates, autocorrects, or merges different colours.
 */
export function normalizeColourForMatching(colour: string | null | undefined): string {
  if (!colour) return '';
  return String(colour).trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Generates the canonical matching key:
 * Uses serial number (stored and compared as text) + normalized colour.
 * Both serial and colour are required for a match.
 * Design name is NEVER used as a substitute for a missing serial or colour match.
 */
export function getMatchingKey(serial: string | null | undefined, colour: string | null | undefined): string {
  const normSerial = String(serial || '').trim().toLowerCase();
  const normColour = normalizeColourForMatching(colour);
  if (!normSerial || !normColour) return '';
  return `${normSerial}:::${normColour}`;
}

/**
 * Matches extracted stock rows against the shared image library
 * and groups the results by serial number.
 */
export function matchStockRowsWithImages(
  stockRows: ExtractedRowItem[],
  images: StoredImage[]
): MatchingSummary {
  // 1. Build an index map of shared images by (serial + normalized colour)
  const imageMap = new Map<string, StoredImage>();
  for (const img of images) {
    if (!img.serial || !img.colour) continue;
    const key = getMatchingKey(img.serial, img.colour);
    if (key && !imageMap.has(key)) {
      imageMap.set(key, img);
    }
  }

  // 2. Match each stock row against the shared library
  const matchedRows: MatchedStockRow[] = [];
  let totalPieces = 0;
  let matchedRowsCount = 0;
  let missingRowsCount = 0;

  for (const row of stockRows) {
    const rawSerial = String(row.serial || '').trim();
    const rawColour = String(row.colour || '').trim();
    const rawPcs = row.pcs;

    // Piece quantity summation
    const numericPcs = parseFloat(String(rawPcs || '0').replace(/,/g, ''));
    if (!isNaN(numericPcs)) {
      totalPieces += numericPcs;
    }

    const key = getMatchingKey(rawSerial, rawColour);
    const matchedImage = key ? (imageMap.get(key) || null) : null;
    const isMatched = matchedImage !== null;

    if (isMatched) {
      matchedRowsCount++;
    } else {
      missingRowsCount++;
    }

    matchedRows.push({
      id: row.id,
      serial: rawSerial,
      colour: rawColour, // Preserve original colour label exactly
      design: row.design || null,
      pcs: rawPcs,
      matchedImage,
      isMatched,
    });
  }

  // 3. Group rows by serial number
  const serialGroupsMap = new Map<string, {
    serial: string;
    designs: Set<string>;
    items: MatchedStockRow[];
    totalPcs: number;
  }>();

  for (const row of matchedRows) {
    const serialKey = row.serial || 'Unknown';
    if (!serialGroupsMap.has(serialKey)) {
      serialGroupsMap.set(serialKey, {
        serial: serialKey,
        designs: new Set(),
        items: [],
        totalPcs: 0,
      });
    }

    const group = serialGroupsMap.get(serialKey)!;
    group.items.push(row);
    if (row.design) {
      group.designs.add(row.design);
    }

    const pcsVal = parseFloat(String(row.pcs || '0').replace(/,/g, ''));
    if (!isNaN(pcsVal)) {
      group.totalPcs += pcsVal;
    }
  }

  // 4. Sort serial groups (numeric ascending if numbers, else alphabetical)
  const sortedSerialKeys = Array.from(serialGroupsMap.keys()).sort((a, b) => {
    const numA = parseInt(a, 10);
    const numB = parseInt(b, 10);
    if (!isNaN(numA) && !isNaN(numB)) {
      return numA - numB;
    }
    return a.localeCompare(b);
  });

  let fullyMatchedSerialsCount = 0;
  const groups: SerialMatchGroup[] = [];

  for (const serialKey of sortedSerialKeys) {
    const g = serialGroupsMap.get(serialKey)!;
    const designName = g.designs.size > 0 ? Array.from(g.designs)[0] : null;

    const matchedCount = g.items.filter((i) => i.isMatched).length;
    const missingCount = g.items.length - matchedCount;
    const isFullyMatched = missingCount === 0;

    if (isFullyMatched && g.items.length > 0) {
      fullyMatchedSerialsCount++;
    }

    groups.push({
      serial: g.serial,
      designName,
      totalPcs: g.totalPcs,
      items: g.items,
      matchedCount,
      missingCount,
      isFullyMatched,
    });
  }

  return {
    totalRows: stockRows.length,
    totalPieces,
    matchedRowsCount,
    missingRowsCount,
    totalSerialsCount: groups.length,
    fullyMatchedSerialsCount,
    groups,
  };
}
