import { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, screen, clipboard, shell, nativeImage, dialog } from 'electron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { startMonitor, stopMonitor, probeFocusedTextbox } from './monitor.js';
import { getSettings, getGeminiApiKey, setGeminiApiKey, clearGeminiApiKey, setGeminiModel } from './settings-store.js';
import { getPermissions, setAllowedFolders, setCalendarEnabled } from './permissions-store.js';
import { scanFiles, scoreFiles } from './file-context.js';
import { offlineSuggest } from './offline-suggest.js';
import { aiAnalyze, aiTest, getAiStatus } from './ai-suggest.js';
import { execFile } from 'child_process';
import {
  ensureBackend, stopBackend, backendHealth, backendSearch,
  backendIndexStart, backendIndexStatus, backendAiQuery,
  backendClipAdd, backendClipHistory, backendClipSearch,
  backendGraphStats, backendGraphEntities, backendGraphEntity, backendGraphTasks,
  backendGraphRelated,
} from './backend-client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged;
const devBaseUrl = process.env.FLOWSTATE_DEV_URL || 'http://localhost:5173/';

let mainWindow = null;
let overlayWindow = null;
let tray = null;
let appMode = 'shortcut'; // 'shortcut' | 'always-on'
let registeredShortcut = 'Ctrl+Shift+Space';

function updateTrayTooltip() {
  if (!tray) return;
  const mode = appMode === 'always-on' ? 'Always-on' : 'Shortcut';
  const key = getGeminiApiKey() ? 'Gemini key set' : 'Gemini key missing';
  tray.setToolTip(`FlowState — ${mode} · ${key}`);
}

function trayIconDataUrl() {
  // Real 16x16 PNG (orange bolt). The previous string here was not a valid
  // PNG — tray creation failed silently, leaving no way to reopen the app.
  return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAGrSURBVDhPtZI/SBthGMYdHd3sWe01piZXE/UqSF3EjI6OBR3cjKbaGKPmj/YSIiotOIhQESeHdhBHKf4BOxQKDiI4OJRicajQQh3akkLh/ZV48fS7i6PP+vF7n+d9vreq6i6FFTawQhGsZtP9dquwuqtl9sm85FuL5FrgZRhmQjD9GMkG35FsvudmHDHbZkrBPCHfigOvD8JmBrIGpINIqumcKX/EzdrOBfNUgfPt8P0L/PoB+Q5IBWDyETLhvyCpq0mkYL5R4FLsnUUutZFyYCb8MN6IJHzvVXf3zgtd8O8vnB15YBI+GNPhhf6wPKDNdBfG54+2+2YWVvpgrluF4w/geX2vHd8KRxW4VNi3E3vAlY53VHi0AUbu58oJQhEFTgdhtR92l2BvGX7/hD8XkGm5AdfDcN3A1Qo1Cnxz561XdoK34yocqysNuD4wyRj7Hjj31C7y66EHlmHt1IEvU6QDhkwFikrbx9u2++sel7MGg7XeY5LJxmeS9Bedtg824MOaB5aoFnezjkjohiR8n9S2y7GHtPOKzpUkY3qnjDZES18lMS1OrDL4H5t1zNILNyHyAAAAAElFTkSuQmCC';
}

function tryPasteIntoActiveApp(filePath = '') {
  if (process.platform !== 'win32') return;
  try {
    const scriptPath = path.join(__dirname, 'paste.ps1');
    const args = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath];
    if (filePath) args.push('-FilePath', filePath);
    execFile(
      'powershell.exe',
      args,
      { timeout: 4000, windowsHide: true },
      () => { }
    );
  } catch {
    // ignore
  }
}

// ─── MAIN SETTINGS WINDOW ────────────────────────────────────────────────────
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 820, height: 600, minWidth: 720, minHeight: 520,
    frame: false, transparent: false,
    backgroundColor: '#0d0d14',
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
    },
  });
  if (isDev) mainWindow.loadURL(new URL('index.html', devBaseUrl).toString());
  else mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

// ─── OVERLAY WINDOW ──────────────────────────────────────────────────────────
function createOverlayWindow() {
  overlayWindow = new BrowserWindow({
    width: 420, height: 160,
    frame: false, transparent: true,
    // NOTE: no `resizable: false` — on Windows that silently blocks
    // programmatic setBounds() resizing, which froze the window at creation
    // size (orb showed, card never could).
    alwaysOnTop: true, skipTaskbar: true, show: false,
    hasShadow: false, // window-level shadow draws a rectangle around transparency
    // Never take focus: clicking the card must not steal focus from the
    // target app, or the follow-up Ctrl+V paste lands nowhere.
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-overlay.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
    },
  });
  if (isDev) overlayWindow.loadURL(new URL('overlay.html', devBaseUrl).toString());
  else overlayWindow.loadFile(path.join(__dirname, '../dist/overlay.html'));
  overlayWindow.on('blur', () => overlayWindow.hide());
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.webContents.on('did-finish-load', () => markOverlayReady());
  overlayWindow.on('closed', () => { overlayWindow = null; _overlayReady = false; });
}

// ─── OVERLAY CONTROL ─────────────────────────────────────────────────────────
const OVERLAY_W = 420;
const ORB_SIZE = 64;

// Renderer readiness: sending 'overlay:suggestion' before the overlay page
// finished loading silently dropped the message — the window showed empty.
let _overlayReady = false;
let _overlayQueue = [];

function overlaySend(channel, payload) {
  if (_overlayReady && overlayWindow) {
    overlayWindow.webContents.send(channel, payload);
  } else {
    _overlayQueue.push([channel, payload]);
  }
}

function markOverlayReady() {
  _overlayReady = true;
  for (const [ch, p] of _overlayQueue) overlayWindow?.webContents.send(ch, p);
  _overlayQueue = [];
}

// ── Loading orb: instant "I heard you" feedback while analysis runs ────────
let _loadingShown = false;

function showLoadingOrb(anchor) {
  if (!overlayWindow) return;
  // Never shrink a visible suggestion card down to an orb
  if (overlayWindow.isVisible() && !_loadingShown) return;
  const cursor = screen.getCursorScreenPoint();
  const hasAnchor = anchor?.x != null && anchor?.y != null && (anchor.width || 0) > 0;
  const refPoint = hasAnchor ? { x: anchor.x, y: anchor.y } : cursor;
  const wa = screen.getDisplayNearestPoint(refPoint).workArea;

  let x, y;
  if (hasAnchor) {
    x = anchor.x;
    const below = anchor.y + (anchor.height || 0) + 8;
    y = (below + ORB_SIZE <= wa.y + wa.height) ? below : (anchor.y - ORB_SIZE - 8);
  } else {
    x = cursor.x + 12;
    y = cursor.y + 16;
  }
  x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - ORB_SIZE - 8));
  y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - ORB_SIZE - 8));

  _loadingShown = true;
  overlayWindow.setBounds({ x: Math.round(x), y: Math.round(y), width: ORB_SIZE, height: ORB_SIZE });
  overlaySend('overlay:loading', {});
  overlayWindow.showInactive();

  // Safety: orb never lingers past 8s even if analysis dies
  clearTimeout(overlayWindow._dismissTimer);
  overlayWindow._dismissTimer = setTimeout(() => { if (_loadingShown) hideOverlay(); }, 8000);
}

function hideLoadingOrb() {
  if (_loadingShown) { _loadingShown = false; hideOverlay(); }
}

function overlayHeightFor(suggestion, expanded = false) {
  const n = suggestion?.files?.length || 0;
  if (!n) return 170;
  const rows = expanded ? Math.min(n, 8) : Math.min(n, 3);
  const showMore = !expanded && n > 3 ? 34 : 0;
  return 92 + rows * 48 + showMore + 16;
}

export function showOverlayWithSuggestion(suggestion, opts = {}) {
  if (!overlayWindow) return;
  const cursor = screen.getCursorScreenPoint();
  const anchor = opts?.anchor;
  const hasAnchor = anchor?.x != null && anchor?.y != null && (anchor.width || 0) > 0;
  const refPoint = hasAnchor ? { x: anchor.x, y: anchor.y } : cursor;

  const wa = screen.getDisplayNearestPoint(refPoint).workArea;
  const H = overlayHeightFor(suggestion);

  let x, y;
  if (hasAnchor) {
    // Dropdown feel: align with the textbox's left edge, prefer just below
    // its bottom edge; flip above when there's no room.
    x = anchor.x;
    const below = anchor.y + (anchor.height || 0) + 8;
    y = (below + H <= wa.y + wa.height) ? below : (anchor.y - H - 8);
  } else {
    x = cursor.x + 12;
    y = cursor.y + 16;
  }
  x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - OVERLAY_W - 8));
  y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - H - 8));

  // Orb → card transition: resizing a visible transparent window glitches
  // on Windows (black square artifacts). Hide, resize, re-show.
  const wasVisible = overlayWindow.isVisible();
  if (wasVisible) overlayWindow.hide();
  _loadingShown = false; // suggestion replaces the orb
  overlayWindow.setBounds({ x: Math.round(x), y: Math.round(y), width: OVERLAY_W, height: H });
  overlaySend('overlay:suggestion', suggestion);
  overlayWindow.showInactive();
  console.log(`[FlowState] overlay card: type=${suggestion.type} files=${suggestion.files?.length || 0} bounds=${OVERLAY_W}x${H}@${Math.round(x)},${Math.round(y)}`);

  // Auto-dismiss after 12s
  clearTimeout(overlayWindow._dismissTimer);
  overlayWindow._dismissTimer = setTimeout(() => overlayWindow?.hide(), 12000);
}

export function resizeOverlay(height) {
  if (!overlayWindow || !overlayWindow.isVisible()) return;
  const b = overlayWindow.getBounds();
  const wa = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea;
  const H = Math.min(Math.round(height), wa.height - 16);
  // Keep the card inside the work area: shift up if the taller card overflows
  const y = Math.min(b.y, wa.y + wa.height - H - 8);
  overlayWindow.setBounds({ x: b.x, y: Math.round(y), width: OVERLAY_W, height: H });
}

export function hideOverlay() {
  overlayWindow?.hide();
}

// ─── SHORTCUT REGISTRATION ───────────────────────────────────────────────────
const SHORTCUT_FALLBACKS = ['Ctrl+Shift+Space', 'Ctrl+Alt+Space', 'Ctrl+Shift+F', 'Ctrl+`', 'Alt+F'];

async function onShortcutPressed() {
  // Probe first (Rust probe ≈ 100ms), THEN place the orb at the textbox —
  // showing it at the mouse cursor pre-probe put it in the wrong place.
  const focused = await probeFocusedTextbox();
  if (focused?.text && focused.text.length >= 3) {
    await analyzeAndShow(focused.text, focused.source, { anchor: focused.anchor });
    return;
  }
  const text = clipboard.readText().trim();
  if (text.length < 3) return;
  await analyzeAndShow(text, 'Clipboard');
}

function registerShortcut(accelerator) {
  globalShortcut.unregisterAll();
  // Try requested accelerator first, then fallbacks. Registration fails when
  // another app (or a stale FlowState instance) already owns the combo.
  const candidates = [accelerator, ...SHORTCUT_FALLBACKS.filter((s) => s !== accelerator)];
  for (const accel of candidates) {
    let ok = false;
    try { ok = globalShortcut.register(accel, onShortcutPressed); } catch { ok = false; }
    if (ok) {
      registeredShortcut = accel;
      rebuildTrayMenu();
      if (accel !== accelerator) {
        console.warn(`[FlowState] '${accelerator}' unavailable (held by another app) — registered '${accel}' instead`);
        mainWindow?.webContents.send('shortcut:changed', { requested: accelerator, actual: accel });
      } else {
        console.log('[FlowState] Shortcut registered:', accel);
      }
      return { ok: true, shortcut: accel };
    }
    console.warn('[FlowState] Shortcut failed:', accel);
  }
  registeredShortcut = accelerator;
  return { ok: false, shortcut: accelerator, error: 'All accelerators unavailable' };
}

// ─── FILE CONTEXT CACHE ──────────────────────────────────────────────────────
// getFileContext walks folders synchronously — doing that on every keystroke
// pause froze the main process. Cache the walk; only the query-matching part
// is cheap enough to run per call.
let _filesCache = null;
let _filesCacheAt = 0;
const FILE_CTX_TTL_MS = 30000;

function getCachedFileContext(queryText) {
  const perms = getPermissions();
  const now = Date.now();
  if (!_filesCache || now - _filesCacheAt > FILE_CTX_TTL_MS) {
    _filesCache = scanFiles(perms.allowedFolders);   // slow walk, cached
    _filesCacheAt = now;
  }
  return {
    allowedFolders: perms.allowedFolders,
    recentFiles: _filesCache.slice(0, 12),
    matchedFiles: scoreFiles(_filesCache, queryText), // cheap, per query
  };
}

// ─── ANALYZE + SHOW ──────────────────────────────────────────────────────────
// Two clean tiers:
//   TIER 1 — OFFLINE (offline-suggest.js): local file matching only. Zero
//     network, zero backend, zero API key. Must always work.
//   TIER 2 — AI (ai-suggest.js): local backend analyze + Gemini (only when
//     the user saved a key). Handles rewrite/smartreply/calendar and fuzzy
//     intent the offline matcher can't.
// Knowledge-graph enrichment rides on top of an offline hit asynchronously —
// it's local (backend on 127.0.0.1) and never blocks the card.
async function analyzeAndShow(text, appName = 'Unknown', meta = {}) {
  // Orb near the textbox while we think (no-op if a card is already up)
  showLoadingOrb(meta?.anchor || null);
  // Window title gives the analyzer context ("Reply to Jane - Outlook" beats "olk")
  if (meta?.title) appName = `${appName} — ${String(meta.title).slice(0, 80)}`;
  const t0 = Date.now();
  const fileCtx = getCachedFileContext(text);

  // TIER 1 — offline, instant
  const offline = offlineSuggest(text, fileCtx);
  if (offline) {
    console.log(`[FlowState] offline suggestion in ${Date.now() - t0}ms (files=${offline.files?.length || 0})`);
    showOverlayWithSuggestion(offline, { anchor: meta?.anchor || null });
    enrichFromGraph(offline, text);
    return;
  }

  // TIER 2 — AI (backend + Gemini race inside ai-suggest.js)
  // Permission-scoped file list with FULL PATHS for the LOCAL backend only —
  // Gemini never sees paths (ai-suggest strips to names).
  const recentFiles = (fileCtx.recentFiles || []).map((f) => ({
    name: f.name, path: f.path, size: f.size,
  }));
  const winner = await aiAnalyze({ text, appName, fileCtx, recentFiles });
  updateTrayTooltip();

  if (winner) {
    console.log(`[FlowState] AI suggestion in ${Date.now() - t0}ms (type=${winner.type}, engine=${winner.engine})`);
    showOverlayWithSuggestion(winner, { anchor: meta?.anchor || null });
    return;
  }

  console.log(`[FlowState] no suggestion (all paths passed, ${Date.now() - t0}ms)`);
  hideLoadingOrb();
}

// Knowledge-graph enrichment, async: files LINKED to the query (entity
// mentions, semantic similarity; Obsidian vault later feeds the same
// graph). Merged into the visible list when they arrive.
function enrichFromGraph(suggestion, text) {
  backendGraphRelated(text, 6).then((res) => {
    if (!res?.ok || !Array.isArray(res.files) || !res.files.length) return;
    const have = new Set(suggestion.files.map((f) => f.path));
    let added = 0;
    for (const rf of res.files) {
      if (have.has(rf.path) || !fs.existsSync(rf.path)) continue;
      let size = 0;
      try { size = fs.statSync(rf.path).size; } catch { }
      suggestion.files.push({
        name: rf.filename,
        path: rf.path,
        size,
        source: rf.source,          // 'graph' | 'semantic'
        via: rf.via || '',
      });
      added += 1;
      if (suggestion.files.length >= 8) break;
    }
    if (added > 0 && overlayWindow?.isVisible()) {
      overlaySend('overlay:suggestion', suggestion);
    }
  }).catch(() => { });
}

// ─── IPC HANDLERS ────────────────────────────────────────────────────────────
function registerIpc() {
  // From main window
  ipcMain.handle('app:getMode', () => appMode);
  ipcMain.handle('app:setMode', async (_, mode) => {
    appMode = mode;
    if (mode === 'always-on') startMonitor((text, source, meta) => analyzeAndShow(text, source, meta));
    else { stopMonitor(); }
    updateTrayTooltip();
    return { mode };
  });
  ipcMain.handle('app:getShortcut', () => registeredShortcut);
  ipcMain.handle('app:setShortcut', (_, shortcut) => registerShortcut(shortcut));
  ipcMain.handle('app:minimize', () => mainWindow?.minimize());
  // Close = hide to tray; FlowState keeps running in the background
  // (shortcut + always-on stay live). Quit is explicit via tray menu.
  ipcMain.handle('app:close', () => mainWindow?.hide());
  ipcMain.handle('app:quit', () => quitApp());

  // Demo: main window triggers a suggestion directly
  ipcMain.handle('demo:triggerSuggestion', (_, suggestion) => {
    showOverlayWithSuggestion(suggestion);
  });
  ipcMain.handle('demo:hideOverlay', () => hideOverlay());

  // From overlay
  ipcMain.handle('overlay:accept', (_, payload) => {
    hideOverlay();
    if (!payload?.text) return;

    const isFile = payload.type === 'file' && fs.existsSync(payload.text);
    if (!isFile) clipboard.writeText(payload.text);

    // Delay: let Windows return focus to the target app after the overlay
    // hides — pasting immediately lands in the wrong (or no) window.
    setTimeout(() => {
      tryPasteIntoActiveApp(isFile ? payload.text : '');
    }, 350);

    mainWindow?.webContents.send('demo:accepted', payload);
  });
  ipcMain.handle('overlay:dismiss', () => hideOverlay());
  ipcMain.handle('overlay:resize', (_evt, height) => resizeOverlay(Number(height) || 170));

  // AI settings
  ipcMain.handle('ai:getSettings', () => getSettings());
  ipcMain.handle('ai:setGeminiApiKey', (_evt, key) => setGeminiApiKey(key));
  ipcMain.handle('ai:clearGeminiApiKey', () => clearGeminiApiKey());
  ipcMain.handle('ai:setGeminiModel', (_evt, model) => setGeminiModel(model));
  ipcMain.handle('ai:getStatus', () => getAiStatus());
  ipcMain.handle('ai:test', (_evt, testText) => aiTest(testText));

  // Permissions
  ipcMain.handle('perm:get', () => getPermissions());
  ipcMain.handle('perm:setAllowedFolders', (_evt, folders) => {
    _filesCache = null;
    return setAllowedFolders(folders);
  });
  ipcMain.handle('perm:setCalendarEnabled', (_evt, enabled) => setCalendarEnabled(enabled));

  ipcMain.handle('perm:pickFolders', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Allow FlowState to access folders',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (res.canceled) return { canceled: true, folders: [] };
    const r = setAllowedFolders(res.filePaths || []);
    _filesCache = null;
    // Kick off indexing of newly allowed folders (fire and forget)
    backendIndexStart(r.allowedFolders).catch(() => { });
    return { canceled: false, folders: r.allowedFolders };
  });

  // Backend: health + semantic search + indexing + AI + clipboard
  ipcMain.handle('backend:health', () => backendHealth());
  ipcMain.handle('backend:search', (_evt, query, limit) => backendSearch(String(query || ''), Number(limit) || 8));
  ipcMain.handle('backend:indexStart', () => {
    const perms = getPermissions();
    if (!perms.allowedFolders?.length) return { ok: false, error: 'No allowed folders. Pick folders in Settings first.' };
    return backendIndexStart(perms.allowedFolders);
  });
  ipcMain.handle('backend:indexStatus', () => backendIndexStatus());
  ipcMain.handle('ai:query', (_evt, prompt, context) => backendAiQuery(String(prompt || ''), context || null));
  ipcMain.handle('clip:history', (_evt, limit) => backendClipHistory(Number(limit) || 50));
  ipcMain.handle('clip:search', (_evt, query, limit) => backendClipSearch(String(query || ''), Number(limit) || 8));
  ipcMain.handle('graph:stats', () => backendGraphStats());
  ipcMain.handle('graph:entities', (_evt, type, limit) => backendGraphEntities(type || null, Number(limit) || 50));
  ipcMain.handle('graph:entity', (_evt, name) => backendGraphEntity(String(name || '')));
  ipcMain.handle('graph:tasks', (_evt, limit) => backendGraphTasks(Number(limit) || 50));
}

// ─── CLIPBOARD → BACKEND HISTORY ─────────────────────────────────────────────
// Poll clipboard and push new text into backend clipboard history (embedded,
// semantically searchable, auto-cleaned after 30 min by the backend).
let _clipTimer = null;
let _lastClip = '';
function startClipboardCapture() {
  stopClipboardCapture();
  _clipTimer = setInterval(async () => {
    try {
      const text = clipboard.readText();
      if (!text || text === _lastClip || text.length < 3 || text.length > 10000) return;
      _lastClip = text;
      await backendClipAdd(text);
    } catch { /* backend offline — ignore */ }
  }, 2000);
}
function stopClipboardCapture() {
  if (_clipTimer) { clearInterval(_clipTimer); _clipTimer = null; }
}

// ─── QUIT (single cleanup path — app.exit() skips will-quit) ────────────────
function quitApp() {
  try { globalShortcut.unregisterAll(); } catch { }
  try { stopMonitor(); } catch { }
  try { stopClipboardCapture(); } catch { }
  try { stopBackend(); } catch { }
  try { tray?.destroy(); } catch { }
  app.exit(0);
}

// ─── TRAY ─────────────────────────────────────────────────────────────────────
// FlowState lives here: closing the settings window keeps the shortcut +
// always-on monitor running in the background (Raycast-style). The tray is
// the way back in — and the explicit way out.
function openSettings() {
  if (!mainWindow) createMainWindow();
  mainWindow.show();
  mainWindow.focus();
}

function rebuildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open FlowState Settings', click: openSettings },
    { label: `Shortcut: ${registeredShortcut}`, enabled: false },
    { type: 'separator' },
    { label: 'Quit FlowState (stop background service)', click: quitApp },
  ]));
}

function createTray() {
  const img = nativeImage.createFromDataURL(trayIconDataUrl());
  if (img.isEmpty()) throw new Error('tray icon failed to decode');
  tray = new Tray(img);
  updateTrayTooltip();
  rebuildTrayMenu();
  tray.on('click', openSettings);
  tray.on('double-click', openSettings);
  console.log('[FlowState] tray ready');
}

// ─── APP LIFECYCLE ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  createMainWindow();
  createOverlayWindow();
  registerIpc();
  registerShortcut(registeredShortcut);

  try { createTray(); } catch (e) { console.error('[FlowState] tray FAILED:', e?.message); }
  updateTrayTooltip();

  // Start local backend (health-check first, spawn if down), then clipboard capture
  ensureBackend().then((r) => {
    console.log('[FlowState] backend:', JSON.stringify(r));
    if (r.running) startClipboardCapture();
  });

  // Pre-warm the folder scan so the FIRST shortcut press doesn't pay for it
  setTimeout(() => { try { getCachedFileContext(''); } catch { } }, 1500);

  app.on('activate', () => { if (!mainWindow) createMainWindow(); });
});

app.on('window-all-closed', (e) => e.preventDefault());
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopMonitor();
  stopClipboardCapture();
  stopBackend();
});

// Single instance — ALWAYS. Stacked dev instances repeatedly caused the
// global shortcut to be held by a stale process ("Shortcut failed") and
// split-brain backends on port 8787.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
  });
}
