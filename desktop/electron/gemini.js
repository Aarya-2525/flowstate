const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

// ─── Helpers ────────────────────────────────────────────────────────────────

function toText(candidate) {
  const parts = candidate?.content?.parts || [];
  return parts.map((p) => p.text || '').join('').trim();
}

function safeJsonParse(text) {
  if (!text) return null;
  const trimmed = text.trim();

  // Strip markdown code fences (```json ... ``` or ``` ... ```)
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Try direct parse first
  try { return JSON.parse(unfenced); } catch { /* continue */ }

  // Try to extract any JSON object from the string (handles trailing garbage)
  const match = unfenced.match(/\{[\s\S]*\}/);
  if (match) {
    try { return JSON.parse(match[0]); } catch { /* continue */ }
  }
  return null;
}

/** Friendly error message for common Gemini HTTP errors */
function friendlyGeminiError(status, body) {
  if (status === 429) {
    // body often contains retryDelay or quotaId
    const retryDelay = body?.error?.details?.find?.((d) => d['@type']?.includes('RetryInfo'))?.retryDelay;
    const wait = retryDelay ? ` (retry in ${retryDelay})` : '';
    return `Rate limit hit${wait}. Free-tier quota exceeded — wait a moment or switch to gemini-1.5-flash.`;
  }
  if (status === 400) return `Bad request — check model name or prompt format.`;
  if (status === 401 || status === 403) return `Invalid or missing API key (${status}).`;
  if (status === 404) return `Model not found (404) — the model name may be invalid for your region/plan.`;
  if (status === 503) return `Gemini service temporarily unavailable (503). Try again shortly.`;
  const msg = body?.error?.message || '';
  return `Gemini API error ${status}${msg ? ': ' + msg.slice(0, 120) : ''}`;
}

/** Sleep for ms milliseconds */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── System Prompt ───────────────────────────────────────────────────────────

const SYSTEM_PROMPT = [
  'You are FlowState, a calm desktop assistant that appears only when useful.',
  'Given the user\'s in-progress textbox text, infer their intent and return ONE actionable suggestion.',
  'Return ONLY valid JSON — no markdown fences, no extra text — matching this exact schema:',
  '{',
  '  "type": "none" | "rewrite" | "smartreply" | "file" | "calendar" | "focus" | "search" | "task" | "decision",',
  '  "intent": "short intent label",',
  '  "confidence": 0.0-1.0,',
  '  "title": "one-line suggestion (max 60 chars)",',
  '  "subtitle": "short contextual reason (max 80 chars)",',
  '  "action_label": "verb on button (max 12 chars)",',
  '  "payload": "text to copy/paste or command string",',
  '  "rationale": "very short explanation (max 80 chars)"',
  '}',
  '',
  'Rules:',
  '- Do NOT include an "alternatives" array — keep response compact.',
  '- If text is not actionable or confidence < 0.65, return type="none" and confidence < 0.5.',
  '- Keep ALL string values SHORT. Never repeat the user\'s text verbatim in your output.',
  '- Be privacy-preserving: do not invent private data.',
  '- For engineering/academic/textbook context: suggest search queries, definitions, or study tools.',
  '- For file/report context: suggest attaching a relevant file.',
  '- For scheduling context: suggest calendar availability.',
].join('\n');

// ─── Main Export ─────────────────────────────────────────────────────────────

export async function geminiAnalyze({ apiKey, model, text, appName, context, retries = 3, timeoutMs = 20000 }) {
  // retries/timeoutMs: the live suggestion path passes retries=0 + short
  // timeout — retry backoff (2s+4s sleeps) made overlays take 20-30s on
  // free-tier 429s. The settings "Test API" button keeps full retries.
  const m = model || 'gemini-1.5-flash';
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const userText = [
    `Active app: ${appName || 'Unknown'}`,
    `Textbox text:\n${text || ''}`,
    context ? `\n\nContext (local, user-approved):\n${JSON.stringify(context).slice(0, 4000)}` : '',
  ].join('\n');

  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 512,
      responseMimeType: 'application/json',
    },
  };

  const MAX_ATTEMPTS = Math.max(1, retries + 1);
  let lastErr = null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      // Exponential backoff: 2s, 4s
      await sleep(2000 * attempt);
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      lastErr = new Error(e?.name === 'AbortError' ? `Gemini timed out after ${timeoutMs}ms` : String(e?.message || e));
      continue;
    }
    clearTimeout(timer);

    // Success path
    if (res.ok) {
      const data = await res.json();
      const textOut = toText(data?.candidates?.[0]);
      const parsed = safeJsonParse(textOut);
      if (!parsed || typeof parsed !== 'object') {
        const e = new Error('Gemini returned non-JSON');
        e.details = textOut?.slice(0, 200);
        throw e;
      }
      return parsed;
    }

    // Parse error body for friendly message
    let errBody = null;
    try { errBody = await res.clone().json(); } catch { /* ignore */ }

    // Retry on rate limit / server errors, throw immediately on client errors
    if (res.status === 429 || res.status === 503) {
      lastErr = new Error(friendlyGeminiError(res.status, errBody));
      lastErr.status = res.status;
      lastErr.details = JSON.stringify(errBody)?.slice(0, 300);
      // continue loop to retry
    } else {
      // 400, 401, 403, 404 — no point retrying
      const e = new Error(friendlyGeminiError(res.status, errBody));
      e.status = res.status;
      e.details = JSON.stringify(errBody)?.slice(0, 300);
      throw e;
    }
  }

  // All retries exhausted
  throw lastErr || new Error('Gemini request failed after retries');
}
