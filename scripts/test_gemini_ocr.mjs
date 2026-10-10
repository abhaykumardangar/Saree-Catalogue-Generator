import * as fs from 'fs';

// Read .env
const envText = fs.readFileSync('.env', 'utf-8');
const apiKeyMatch = envText.match(/VITE_GEMINI_API_KEY=(.*)/);
const apiKey = apiKeyMatch ? apiKeyMatch[1].trim() : '';

console.log('API Key available:', !!apiKey);

async function testGeminiOcr() {
  const imageBuffer = fs.readFileSync('test_assets/sheet_204958.jpeg');
  const base64Image = imageBuffer.toString('base64');

  const prompt = `You are a specialized OCR tool for saree and textile printed stock sheets.
Extract all inventory line items from this printed stock sheet photograph.
For each item, extract:
- "serial": string (The item / design number. Stored as text. If combined with colour, split at FIRST space only).
- "colour": string (The EXACT colour name as written, e.g. "C GREEN", "N BLUE", "MARUN", "RAMA", "WINE". Never merge, autocorrect or guess colour names).
- "design": string | null (Design name, if available on sheet, otherwise null).
- "pcs": number | null (Quantity in pieces. If unreadable or missing, use null. Never guess or assume zero).
- "isUncertain": boolean (True if any field is blurry, partially cropped, unreadable or ambiguous).

Return ONLY a JSON array of objects conforming to:
[
  {
    "serial": "1807",
    "colour": "MARUN",
    "design": "SURYA",
    "pcs": 61,
    "isUncertain": false
  }
]`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`;

  const requestBody = {
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: "image/jpeg",
              data: base64Image
            }
          }
        ]
      }
    ],
    generationConfig: {
      response_mime_type: "application/json",
      temperature: 0.1
    }
  };

  console.log('Sending request to Gemini API...');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody)
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error('Gemini error:', res.status, errorText);
    return;
  }

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  console.log('\n--- Gemini Response Sample (first 10 items) ---');
  const items = JSON.parse(text);
  console.log(`Total extracted items: ${items.length}`);
  console.log('All extracted items:', JSON.stringify(items, null, 2));
}

testGeminiOcr().catch(console.error);
