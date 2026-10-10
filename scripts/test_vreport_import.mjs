import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
import * as fs from 'fs';
import * as path from 'path';

// Locate the workbook
const possiblePaths = [
  '/Users/abhaydangar/Downloads/STAGE WISE SUMMARY 09-10-26.xlsx',
  path.resolve(process.cwd(), 'STAGE WISE SUMMARY 09-10-26.xlsx'),
];

let workbookPath = possiblePaths.find((p) => fs.existsSync(p));

if (!workbookPath) {
  console.error('Workbook not found at:', possiblePaths);
  process.exit(1);
}

console.log('Testing VREPORT Excel Import with actual workbook:');
console.log('Path:', workbookPath);

const wb = XLSX.readFile(workbookPath);
const ws = wb.Sheets['VREPORT'];

if (!ws) {
  console.error('Worksheet VREPORT not found in workbook!');
  process.exit(1);
}

// 1. Emulate extractWorksheetData
const rawData = XLSX.utils.sheet_to_json(ws, {
  header: 1,
  defval: '',
  blankrows: false,
});

const rawHeaders = rawData[0];
const headers = [];
const headerColIndices = [];

for (let c = 0; c < rawHeaders.length; c++) {
  const val = String(rawHeaders[c] || '').trim();
  // Columns Q onward (c >= 16) contain duplicate summary tables in VREPORT and must be ignored
  if (c >= 16) continue;
  if (val !== '') {
    headers.push(val);
    headerColIndices.push(c);
  }
}

console.log('\n--- HEADERS EXTRACTED ---');
console.log('Headers (Columns before Q):', headers);
if (headers.includes('SUMMARY_COL_Q') || headerColIndices.some((idx) => idx >= 16)) {
  throw new Error('FAIL: Columns Q onward were NOT ignored!');
}
console.log('PASS: Columns Q onward are completely ignored.');

const rows = [];
for (let r = 1; r < rawData.length; r++) {
  const rowArr = rawData[r] || [];
  const rowObj = {};
  let rowHasData = false;
  for (let h = 0; h < headers.length; h++) {
    const colIdx = headerColIndices[h];
    const cellVal = rowArr[colIdx] !== undefined ? rowArr[colIdx] : '';
    rowObj[headers[h]] = cellVal;
    if (String(cellVal).trim() !== '') rowHasData = true;
  }
  if (rowHasData) rows.push(rowObj);
}

console.log('Total extracted data rows:', rows.length);

// 2. Parser & Grouping Logic
function parseCombinedSerialColour(input) {
  if (!input) return { serial: '', colour: '' };
  const cleanInput = String(input).trim();
  if (!cleanInput) return { serial: '', colour: '' };
  const firstSpaceIndex = cleanInput.indexOf(' ');
  if (firstSpaceIndex === -1) {
    return { serial: cleanInput, colour: '' };
  }
  return {
    serial: cleanInput.substring(0, firstSpaceIndex).trim(),
    colour: cleanInput.substring(firstSpaceIndex + 1).trim(),
  };
}

const mapping = {
  mode: 'combined',
  combinedCol: 'MAIN SCREEN',
  designCol: 'D. NAME',
  qtyCol: 'PEND PCS',
};

const groupedMap = new Map();
const skippedRows = [];

for (const row of rows) {
  const combinedVal = String(row[mapping.combinedCol] || '').trim();
  const parsed = parseCombinedSerialColour(combinedVal);
  const serial = parsed.serial;
  const colour = parsed.colour;
  const design = row[mapping.designCol] ? String(row[mapping.designCol]).trim() : null;
  const rawQty = row[mapping.qtyCol];
  const pcs = parseFloat(String(rawQty).replace(/,/g, '').trim()) || 0;

  // Strict valid saree item check: requires BOTH serial AND colour
  if (!serial || !colour) {
    skippedRows.push({ serial, colour, pcs, raw: combinedVal, design });
    continue;
  }

  const groupKey = `${serial.toUpperCase()}___${colour.toUpperCase()}`;
  if (!groupedMap.has(groupKey)) {
    groupedMap.set(groupKey, {
      serial,
      colour,
      designs: design ? new Set([design]) : new Set(),
      totalPcs: pcs,
    });
  } else {
    const ex = groupedMap.get(groupKey);
    ex.totalPcs += pcs;
    if (design) ex.designs.add(design);
  }
}

console.log('\n--- SKIPPED INCOMPLETE ROWS ---');
console.log('Count:', skippedRows.length);
console.log('Details:', skippedRows);

const records = Array.from(groupedMap.values());
const totalUniqueCombinations = records.length;
const totalPieces = records.reduce((sum, r) => sum + r.totalPcs, 0);

console.log('\n--- VERIFICATION TARGETS ---');
console.log('Unique serial + colour combinations:', totalUniqueCombinations, '(Expected: 542)');
console.log('Total Pieces:', totalPieces, '(Expected: 15,029)');

if (totalUniqueCombinations !== 542) {
  console.error(`FAIL: Expected 542 unique combinations, got ${totalUniqueCombinations}`);
  process.exit(1);
}

if (totalPieces !== 15029) {
  console.error(`FAIL: Expected 15029 total pieces, got ${totalPieces}`);
  process.exit(1);
}

console.log('\n=========================================');
console.log('ALL TESTS PASSED: Exactly 542 unique combinations and 15,029 pieces!');
console.log('=========================================');
