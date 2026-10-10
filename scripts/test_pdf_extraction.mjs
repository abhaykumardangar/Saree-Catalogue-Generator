import * as fs from 'fs';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.js';

function parseCombinedSerialColour(input) {
  if (!input) return { serial: '', colour: '' };
  const cleanInput = String(input).trim();
  if (!cleanInput) return { serial: '', colour: '' };

  const firstSpaceIndex = cleanInput.indexOf(' ');
  if (firstSpaceIndex === -1) {
    return { serial: cleanInput, colour: '' };
  }

  const serial = cleanInput.substring(0, firstSpaceIndex).trim();
  const colour = cleanInput.substring(firstSpaceIndex + 1).trim();

  return { serial, colour };
}

async function runPdfPipeline(filePath) {
  const data = new Uint8Array(fs.readFileSync(filePath));
  const doc = await pdfjsLib.getDocument({ data }).promise;

  let headers = [];
  const extractedRows = [];

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();

    const lineMap = new Map();
    for (const item of content.items) {
      if (!item.str || item.str.trim() === '') continue;
      const y = Math.round(item.transform[5]);
      let lineKey = null;
      for (const existingY of lineMap.keys()) {
        if (Math.abs(existingY - y) <= 3) {
          lineKey = existingY;
          break;
        }
      }
      if (lineKey === null) {
        lineKey = y;
        lineMap.set(lineKey, []);
      }
      lineMap.get(lineKey).push({
        text: item.str.trim(),
        x: Math.round(item.transform[4]),
        width: Math.round(item.width),
      });
    }

    const sortedYs = Array.from(lineMap.keys()).sort((a, b) => b - a);

    for (const y of sortedYs) {
      const itemsInLine = lineMap.get(y);
      itemsInLine.sort((a, b) => a.x - b.x);

      const lineText = itemsInLine.map(i => i.text).join(' ');

      // Check header
      if (
        (lineText.includes('D NO') || lineText.includes('D. NO')) &&
        (lineText.includes('PEND PCS') || lineText.includes('STOCK'))
      ) {
        if (headers.length === 0) {
          headers = itemsInLine.map(i => ({ name: i.text, x: i.x }));
        }
        continue;
      }

      // If headers found, assign each item to the nearest column header whose x <= item.x
      if (headers.length > 0) {
        const rowObj = {};
        for (const it of itemsInLine) {
          // Find which column this item belongs to
          let closestCol = null;
          let minDiff = Infinity;
          for (let c = 0; c < headers.length; c++) {
            const col = headers[c];
            const nextCol = headers[c + 1];
            // If between col.x - 15 and nextCol.x - 5
            const leftBound = col.x - 20;
            const rightBound = nextCol ? nextCol.x - 10 : 9999;
            if (it.x >= leftBound && it.x < rightBound) {
              closestCol = col.name;
              break;
            }
          }
          if (closestCol) {
            rowObj[closestCol] = rowObj[closestCol] ? `${rowObj[closestCol]} ${it.text}` : it.text;
          }
        }

        // Only include if there is something in D NO
        if (rowObj['D NO'] && !rowObj['D NO'].toUpperCase().includes('TOTAL')) {
          extractedRows.push(rowObj);
        }
      }
    }
  }

  console.log(`Found headers:`, headers.map(h => h.name));
  console.log(`Extracted rows matching table: ${extractedRows.length}`);
  console.log(`Sample extracted rows (first 5):`, extractedRows.slice(0, 5));

  // Process rows with Stage 3A grouping logic
  const groupedMap = new Map();
  for (const r of extractedRows) {
    const combined = r['D NO'];
    const { serial, colour } = parseCombinedSerialColour(combined);
    if (!serial || !colour) continue;

    const design = r['D NAME'] || null;
    const pcs = parseFloat(String(r['PEND PCS'] || '0').replace(/,/g, '')) || 0;

    const key = `${serial.toUpperCase()}___${colour.toUpperCase()}`;
    if (!groupedMap.has(key)) {
      groupedMap.set(key, {
        serial,
        colour,
        designs: design ? new Set([design]) : new Set(),
        pcs,
      });
    } else {
      const existing = groupedMap.get(key);
      existing.pcs += pcs;
      if (design) existing.designs.add(design);
    }
  }

  console.log(`Total unique grouped records: ${groupedMap.size}`);
  const totalPcs = Array.from(groupedMap.values()).reduce((a, b) => a + b.pcs, 0);
  console.log(`Total PEND PCS: ${totalPcs}`);
  console.log(`Sample grouped records:`, Array.from(groupedMap.values()).slice(0, 5));
}

runPdfPipeline('test_assets/OLD LEHNGA REPORT 06-10-26.pdf').catch(console.error);
