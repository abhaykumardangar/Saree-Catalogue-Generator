// Supabase Edge Function: extract-stock-sheet
// Hardened server-side OCR service using Google Gemini Flash API.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// 10 MB maximum image size limit
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// Expected image formats
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

// Basic in-memory per-user sliding window rate limiting (15 requests/minute)
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 15;
const userRateLimits = new Map<string, { count: number; windowStart: number }>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = userRateLimits.get(userId);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    userRateLimits.set(userId, { count: 1, windowStart: now });
    return true;
  }

  if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
    return false;
  }

  entry.count++;
  return true;
}

serve(async (req) => {
  // 1. Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed. Use POST.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    // 2. Authentication: Require a valid logged-in user via JWT verification
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: Missing or invalid Authorization header.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error: Missing Supabase environment.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData?.user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: Session is invalid or has expired.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userId = userData.user.id;

    // 3. Per-User Rate Limiting
    if (!checkRateLimit(userId)) {
      return new Response(
        JSON.stringify({
          error: 'Too Many Requests: Rate limit exceeded (maximum 15 requests per minute). Please wait before retrying.',
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Parse request payload
    let body: { imageBase64?: string; mimeType?: string };
    try {
      body = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request payload.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { imageBase64, mimeType = 'image/jpeg' } = body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return new Response(JSON.stringify({ error: 'Missing required field: imageBase64 string.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 5. File size validation (10 MB cap)
    const estimatedBytes = Math.round((imageBase64.length * 3) / 4);
    if (estimatedBytes > MAX_IMAGE_BYTES) {
      return new Response(
        JSON.stringify({
          error: `Payload Too Large: Image size (~${Math.round(estimatedBytes / (1024 * 1024))} MB) exceeds the 10 MB limit.`,
        }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 6. MIME type validation
    const normalizedMime = mimeType.toLowerCase().trim();
    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      return new Response(
        JSON.stringify({
          error: `Unsupported Media Type: "${mimeType}". Accepted image types: JPEG, PNG, WebP.`,
        }),
        { status: 415, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 7. Retrieve server secret
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error: 'Server configuration error: GEMINI_API_KEY secret is not set in Supabase Edge Functions.',
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 8. Build Gemini OCR prompt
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
                  mime_type: normalizedMime,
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
      let sanitizedMessage = 'Gemini OCR model encountered an error';
      try {
        const parsed = JSON.parse(errText);
        if (parsed.error?.message) {
          // Never leak API key or endpoint URLs
          sanitizedMessage = parsed.error.message.replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED_KEY]');
        }
      } catch {
        // Use sanitized default
      }

      return new Response(JSON.stringify({ error: sanitizedMessage }), {
        status: res.status >= 400 && res.status < 500 ? res.status : 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const data = await res.json();
    const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!candidateText) {
      return new Response(JSON.stringify({ error: 'OCR model did not return any readable content.' }), {
        status: 422,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let items: unknown[] = [];
    try {
      items = JSON.parse(candidateText);
      if (!Array.isArray(items)) items = [];
    } catch {
      return new Response(JSON.stringify({ error: 'Failed to parse inventory records from model output.' }), {
        status: 422,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ items }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Internal server error';
    return new Response(JSON.stringify({ error: errorMsg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
