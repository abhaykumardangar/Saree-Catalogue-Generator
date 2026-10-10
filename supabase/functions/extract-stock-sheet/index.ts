// Supabase Edge Function: extract-stock-sheet
// Deno TypeScript environment
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { imageBase64, mimeType } = await req.json();

    if (!imageBase64) {
      return new Response(JSON.stringify({ error: 'Missing imageBase64 payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'GEMINI_API_KEY secret is not set in Supabase Edge Functions' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const prompt = `You are an expert OCR inventory extractor for saree and textile printed stock sheets.
Extract every stock inventory item from this printed sheet image.
Rules:
1. Preserve serial numbers as text.
2. If serial and colour are together, split at the FIRST space only (e.g. "1807 MARUN" -> serial "1807", colour "MARUN").
3. Preserve colour names EXACTLY as written (e.g. "C GREEN", "N BLUE", "B GREEN", "MARUN", "RAMA", "WINE"). Never merge, translate or autocorrect colour names.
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

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: mimeType || 'image/jpeg',
                  data: imageBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          response_mime_type: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return new Response(JSON.stringify({ error: errText }), {
        status: res.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const data = await res.json();
    const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const items = JSON.parse(candidateText || '[]');

    return new Response(JSON.stringify({ items }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
