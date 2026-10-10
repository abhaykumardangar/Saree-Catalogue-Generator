import * as fs from 'fs';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.js';

async function inspectPdf() {
  const data = new Uint8Array(fs.readFileSync('test_assets/OLD LEHNGA REPORT 06-10-26.pdf'));
  const doc = await pdfjsLib.getDocument({ data }).promise;
  console.log(`PDF Pages: ${doc.numPages}`);

  for (let pageNum = 1; pageNum <= Math.min(2, doc.numPages); pageNum++) {
    const page = await doc.getPage(pageNum);
    const textContent = await page.getTextContent();
    console.log(`\n--- Page ${pageNum} Items (${textContent.items.length}) ---`);
    const strings = textContent.items.map(item => item.str).filter(s => s.trim().length > 0);
    console.log(`Total non-empty strings: ${strings.length}`);
    console.log(`Sample strings (first 40):`, strings.slice(0, 40));
    
    // Check positions (y and x)
    const positioned = textContent.items
      .filter(item => item.str && item.str.trim().length > 0)
      .map(item => ({
        text: item.str,
        x: Math.round(item.transform[4]),
        y: Math.round(item.transform[5]),
        width: Math.round(item.width),
        height: Math.round(item.height)
      }));
    console.log(`First 15 positioned items:`, positioned.slice(0, 15));
  }
}

inspectPdf().catch(console.error);
