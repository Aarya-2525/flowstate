/**
 * Backend Client — talks to the FlowState FastAPI server on localhost:8787.
 * Also manages spawning the backend process if it's not already running.
 */
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'http://127.0.0.1:8787';

let backendProc = null;

async function request(method, route, body, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data?.detail || `HTTP ${res.status}`, status: res.status };
    return { ok: true, ...data };
  } catch (e) {
    return { ok: false, offline: true, error: String(e?.message || e) };
  } finally {
    clearTimeout(t);
  }
}

// ── Public API ───────────────────────────────────────────────────────────────

export const backendHealth = () => request('GET', '/health', null, 3000);
export const backendSearch = (query, limit = 8) => request('POST', '/api/search', { query, limit });
export const backendIndexStart = (folders) => request('POST', '/api/index/start', { folders });
export const backendIndexStatus = () => request('GET', '/api/index/status', null, 5000);
export const backendAiQuery = (prompt, context) => request('POST', '/api/ai/query', { prompt, context }, 120000);
export const backendAnalyze = (text, appName, recentFiles = null) =>
  request('POST', '/api/analyze', { text, app_name: appName, recent_files: recentFiles }, 15000);
export const backendClipAdd = (content, sourceApp = '') => request('POST', '/api/clipboard/add', { content, source_app: sourceApp });
export const backendClipHistory = (limit = 50) => request('GET', `/api/clipboard/history?limit=${limit}`, null, 5000);
export const backendClipSearch = (query, limit = 8) => request('POST', '/api/clipboard/search', { query, limit });
export const backendGraphStats = () => request('GET', '/api/graph/stats', null, 5000);
export const backendGraphEntities = (type, limit = 50) =>
  request('GET', `/api/graph/entities?limit=${limit}${type ? `&type=${encodeURIComponent(type)}` : ''}`, null, 5000);
export const backendGraphEntity = (name) => request('GET', `/api/graph/entity?name=${encodeURIComponent(name)}`, null, 5000);
export const backendGraphTasks = (limit = 50) => request('GET', `/api/graph/tasks?limit=${limit}`, null, 5000);
export const backendGraphRelated = (query, limit = 6) =>
  request('POST', '/api/graph/related', { query, limit }, 2500);

// ── Process management ───────────────────────────────────────────────────────

/**
 * Ensure the backend is running: health-check first, spawn if down.
 * Uses the backend venv's python if present.
 */
export async function ensureBackend() {
  const health = await backendHealth();
  if (health.ok) return { running: true, spawned: false };

  const backendDir = path.join(__dirname, '..', 'backend');
  const venvPython = path.join(backendDir, 'venv', 'Scripts', 'python.exe');
  const python = fs.existsSync(venvPython) ? venvPython : 'python';

  try {
    backendProc = spawn(python, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '8787'], {
      cwd: backendDir,
      windowsHide: true,
      stdio: 'ignore',
      detached: false,
    });
    backendProc.on('error', () => { backendProc = null; });
  } catch {
    return { running: false, spawned: false, error: 'spawn failed' };
  }

  // Wait up to 15s for the server to come up
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const h = await backendHealth();
    if (h.ok) return { running: true, spawned: true };
  }
  return { running: false, spawned: true, error: 'backend did not become healthy in 15s' };
}

export function stopBackend() {
  if (backendProc && !backendProc.killed) {
    try { backendProc.kill(); } catch { }
  }
  backendProc = null;
}
