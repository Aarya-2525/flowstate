// ─── AI SUGGESTION TIER (segregated) ─────────────────────────────────────────
// Everything that involves a model lives here, behind one gate:
//   - Gemini (cloud, BYOK)  — runs ONLY when the user saved an API key.
//   - Local backend analyze — Gemma/pattern analysis on 127.0.0.1 (still
//     on-device, but a separate process; treated as the "AI" tier because the
//     offline tier must work even with the backend down).
// The offline tier (offline-suggest.js) never imports from this file, so the
// app is fully usable with zero AI configured; dropping in an API key is the
// only step left to light this tier up.
//
// PRIVACY RULE (hard): Gemini only ever sees the typed textbox snippet and
// file NAMES — never full paths, never folder lists, never file contents.
import fs from 'fs';
import { geminiAnalyze } from './gemini.js';
import { getGeminiApiKey, getGeminiModel } from './settings-store.js';
import { backendAnalyze } from './backend-client.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-1.5-flash';
export const SUGGESTION_THRESHOLD = 0.65;
const GEMINI_LIVE_TIMEOUT_MS = 4000; // live path: never sit in retry backoff

const aiStatus = {
  calls: 0,
  lastCallAt: null,
  lastOk: null,
  lastError: null,
  lastModel: DEFAULT_GEMINI_MODEL,
  lastEngine: null, // 'gemini' | 'local' — which channel produced the last winner
};

export function getAiStatus() {
  return { ...aiStatus, geminiKeySet: Boolean(getGeminiApiKey()) };
}

/** Cloud channel available? (Local backend channel is always attempted.) */
export function geminiEnabled() {
  return Boolean(getGeminiApiKey());
}

// Strip fileCtx down to what Gemini is allowed to see: names, nothing else.
function namesOnlyContext(fileCtx) {
  return {
    matchedFileNames: (fileCtx?.matchedFiles || []).slice(0, 8).map((f) => f.name),
    recentFileNames: (fileCtx?.recentFiles || []).slice(0, 12).map((f) => f.name),
  };
}

// Gemini answers with a filename — resolve it to a real local path (or the
// attach action has nothing to attach). Resolution happens HERE, after the
// response, so the path itself never went over the wire.
function resolvePayloadPath(data, fileCtx) {
  if (data.type !== 'file' || !data.payload || fs.existsSync(data.payload)) return;
  const want = String(data.payload).toLowerCase();
  const hit = (fileCtx?.matchedFiles || []).concat(fileCtx?.recentFiles || [])
    .find((f) => f.name.toLowerCase() === want || f.name.toLowerCase().includes(want));
  if (hit) data.payload = hit.path;
}

// First non-null wins; null only when every source came up empty.
function raceNonNull(promises) {
  return new Promise((resolve) => {
    let pending = promises.length;
    if (!pending) return resolve(null);
    for (const p of promises) {
      p.then((v) => {
        if (v) resolve(v);
        else if (--pending === 0) resolve(null);
      });
    }
  });
}

/**
 * Run the AI tier: local backend + (if key set) Gemini, in parallel.
 * `recentFiles` (names+paths) goes to the LOCAL backend only; Gemini gets
 * names via namesOnlyContext. Returns a suggestion object or null.
 */
export async function aiAnalyze({ text, appName, fileCtx, recentFiles }) {
  const apiKey = getGeminiApiKey();
  const model = getGeminiModel() || DEFAULT_GEMINI_MODEL;

  const backendP = backendAnalyze(text, appName, recentFiles)
    .then((data) => (data?.ok && data.type && data.type !== 'none')
      ? { ...data, engine: 'local' }
      : null)
    .catch(() => null);

  let geminiP = Promise.resolve(null);
  if (apiKey) {
    aiStatus.calls += 1;
    aiStatus.lastCallAt = Date.now();
    aiStatus.lastModel = model;
    aiStatus.lastError = null;
    geminiP = geminiAnalyze({
      apiKey, model, text, appName,
      context: namesOnlyContext(fileCtx),
      retries: 0,
      timeoutMs: GEMINI_LIVE_TIMEOUT_MS,
    }).then((data) => {
      aiStatus.lastOk = true;
      const confidence = Number(data?.confidence ?? 0);
      if (!data?.type || data.type === 'none' || confidence < SUGGESTION_THRESHOLD) return null;
      resolvePayloadPath(data, fileCtx);
      return { ...data, engine: 'gemini' };
    }).catch((e) => {
      aiStatus.lastOk = false;
      aiStatus.lastError = String(e?.message || 'Gemini error');
      return null;
    });
  }

  const winner = await raceNonNull([backendP, geminiP]);
  if (winner) aiStatus.lastEngine = winner.engine;
  return winner;
}

/** Settings "Test API" button — full retries, generous timeout. */
export async function aiTest(testText) {
  const apiKey = getGeminiApiKey();
  const model = getGeminiModel() || DEFAULT_GEMINI_MODEL;
  if (!apiKey) return { ok: false, error: 'API key missing' };
  try {
    const data = await geminiAnalyze({
      apiKey,
      model,
      text: testText || 'reply politely: got it, I will send it tonight',
      appName: 'FlowState Test',
    });
    aiStatus.lastOk = true;
    return { ok: true, data };
  } catch (e) {
    aiStatus.lastOk = false;
    aiStatus.lastError = String(e?.message || 'Gemini error');
    return { ok: false, error: aiStatus.lastError };
  }
}
