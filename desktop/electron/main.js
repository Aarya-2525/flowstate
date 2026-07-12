import { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, screen, clipboard, shell, nativeImage, dialog } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { startMonitor, stopMonitor } from './monitor.js';
import { geminiAnalyze } from './gemini.js';
import { getSettings, getGeminiApiKey, setGeminiApiKey, clearGeminiApiKey, getGeminiModel, setGeminiModel } from './settings-store.js';
import { getPermissions, setAllowedFolders, setCalendarEnabled } from './permissions-store.js';
import { getFileContext } from './file-context.js';
import { execFile } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged;
const devBaseUrl = process.env.FLOWSTATE_DEV_URL || 'http://localhost:5173/';

let mainWindow = null;
let overlayWindow = null;
let tray = null;
let appMode = 'shortcut'; // 'shortcut' | 'always-on'
let registeredShortcut = 'Ctrl+Shift+Space';
const SUGGESTION_THRESHOLD = 0.65;
const DEFAULT_GEMINI_MODEL = 'gemini-1.5-flash';

let aiStatus = {
  calls: 0,
  lastCallAt: null,
  lastOk: null,
  lastError: null,
  lastModel: DEFAULT_GEMINI_MODEL,
};

function updateTrayTooltip() {
  if (!tray) return;
  const mode = appMode === 'always-on' ? 'Always-on' : 'Shortcut';
  const key = getGeminiApiKey() ? 'Gemini key set' : 'Gemini key missing';
  tray.setToolTip(`FlowState — ${mode} · ${key}`);
}

function trayIconDataUrl() {
  // 16x16 PNG (simple orange bolt) as a data URL
  // Generated once to avoid needing assets.
  return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAABR0lEQVQ4T6WTsUoDQRSGv7sJQkQJvYKEQhH2AqKQ2FhY2FjY2GhsbCwM2hQkGgqKq2kQKxEoKQj6A1gk8k2xk0m3u4zv2d2b3b2y6m8l0CkqS8g0mQqkV4q8GkSg0yqk5JqWb7QbqvJk3dA1yHcFf7W8x7m8l7F2g9oS7w5m1d0Y0k8y3EJ7yqgYw2k0n0y1m4gkq8f0p0gV0b7xv8wJ6Q8xkq2m8mSx1C7mE9Jm9b8dK4u0lqQ8mGkVbG8fVwJgUu8m9d4kq+g9mYlZxJc2Yh2Qx5gYxqQp8Z0m0l2c5b5m+2v4oR8h9w9m8d6c0j9m2c3m2Qw8w2m0o5o0w8kY0V2mWl4A3oS4fKZqg3vAAAAAElFTkSuQmCC';
}

function tryPasteIntoActiveApp() {
  if (process.platform !== 'win32') return;
  try {
    const scriptPath = path.join(__dirname, 'paste.ps1');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { timeout: 1200, windowsHide: true },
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
    alwaysOnTop: true, skipTaskbar: true, show: false, resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-overlay.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
    },
  });
  if (isDev) overlayWindow.loadURL(new URL('overlay.html', devBaseUrl).toString());
  else overlayWindow.loadFile(path.join(__dirname, '../dist/overlay.html'));
  overlayWindow.on('blur', () => overlayWindow.hide());
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
}

// ─── OVERLAY CONTROL ─────────────────────────────────────────────────────────
export function showOverlayWithSuggestion(suggestion, opts = {}) {
  if (!overlayWindow) return;
  const cursor = screen.getCursorScreenPoint();
  const anchor = opts?.anchor;
  const anchorPoint = anchor?.x != null && anchor?.y != null
    ? { x: anchor.x + Math.max(8, Math.round((anchor.width || 0) * 0.5)), y: anchor.y }
    : cursor;

  const display = screen.getDisplayNearestPoint(anchorPoint);
  const { bounds } = display;

  // Position above anchor (textbox), clamped to screen
  let x = anchorPoint.x - 210;
  let y = (anchor?.y != null) ? (anchor.y - 180) : (anchorPoint.y - 180);
  x = Math.max(bounds.x + 8, Math.min(x, bounds.x + bounds.width - 428));
  y = Math.max(bounds.y + 8, y);

  overlayWindow.setPosition(Math.round(x), Math.round(y));
  overlayWindow.webContents.send('overlay:suggestion', suggestion);
  overlayWindow.showInactive();

  // Auto-dismiss after 12s
  clearTimeout(overlayWindow._dismissTimer);
  overlayWindow._dismissTimer = setTimeout(() => overlayWindow?.hide(), 12000);
}

export function hideOverlay() {
  overlayWindow?.hide();
}

// ─── SHORTCUT REGISTRATION ───────────────────────────────────────────────────
function registerShortcut(accelerator) {
  globalShortcut.unregisterAll();
  const ok = globalShortcut.register(accelerator, async () => {
    const text = clipboard.readText().trim();
    if (text.length < 3) return;
    await analyzeAndShow(text, 'Clipboard');
  });
  if (!ok) console.warn('[FlowState] Shortcut failed:', accelerator);
  registeredShortcut = accelerator;
}

// ─── ANALYZE + SHOW ──────────────────────────────────────────────────────────
async function analyzeAndShow(text, appName = 'Unknown', meta = {}) {
  const apiKey = getGeminiApiKey();
  const model = getGeminiModel() || DEFAULT_GEMINI_MODEL;
  const perms = getPermissions();
  const fileCtx = getFileContext({ allowedFolders: perms.allowedFolders, queryText: text });

  if (apiKey) {
    try {
      aiStatus.calls += 1;
      aiStatus.lastCallAt = Date.now();
      aiStatus.lastModel = model;
      aiStatus.lastError = null;
      const data = await geminiAnalyze({
        apiKey,
        model,
        text,
        appName,
        context: {
          permissions: perms,
          fileContext: fileCtx,
        },
      });
      aiStatus.lastOk = true;
      updateTrayTooltip();
      const confidence = Number(data?.confidence ?? 0);
      if (data?.type && data.type !== 'none' && confidence >= SUGGESTION_THRESHOLD) {
        showOverlayWithSuggestion(data, { anchor: meta?.anchor || null });
      }
      return;
    } catch (e) {
      aiStatus.calls += 1;
      aiStatus.lastCallAt = Date.now();
      aiStatus.lastModel = model;
      aiStatus.lastOk = false;
      aiStatus.lastError = String(e?.message || 'Gemini error');
      updateTrayTooltip();
      // fall through to local matcher
    }
  }

  // Fallback: lightweight local pattern match (offline/demo safety net)
  const suggestion = localPatternMatch(text);
  if (suggestion && (suggestion.confidence ?? 0) >= SUGGESTION_THRESHOLD) {
    showOverlayWithSuggestion(suggestion, { anchor: meta?.anchor || null });
  }
}

function localPatternMatch(text) {
  const t = text.toLowerCase();
  if (t.includes('report') || t.includes('.pdf') || t.includes('.docx'))
    return { type: 'file', confidence: 0.78, icon: 'file', title: 'Attach: report.pdf', subtitle: 'Recently edited · 2.4 MB', action_label: 'Attach', payload: 'report.pdf' };
  if (t.includes('busy at') || t.includes('meeting') || t.includes('4pm') || t.includes('schedule'))
    return { type: 'calendar', confidence: 0.72, icon: 'calendar', title: 'Suggest: 6–7 PM available', subtitle: 'Based on your calendar', action_label: 'Insert', payload: "I'm free 6–7 PM if that works!" };
  if (t.includes('write') || t.includes('draft') || t.includes('email') || t.includes('compose'))
    return { type: 'rewrite', confidence: 0.68, icon: 'sparkles', title: 'Improve this text', subtitle: 'AI-powered rewrite ready', action_label: 'Apply', payload: text };
  return null;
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
  ipcMain.handle('app:setShortcut', (_, shortcut) => {
    registerShortcut(shortcut);
    return { shortcut };
  });
  ipcMain.handle('app:minimize', () => mainWindow?.minimize());
  ipcMain.handle('app:close', () => mainWindow?.hide());
  ipcMain.handle('app:quit', () => app.exit(0));

  // Demo: main window triggers a suggestion directly
  ipcMain.handle('demo:triggerSuggestion', (_, suggestion) => {
    showOverlayWithSuggestion(suggestion);
  });
  ipcMain.handle('demo:hideOverlay', () => hideOverlay());

  // From overlay
  ipcMain.handle('overlay:accept', (_, payload) => {
    hideOverlay();
    // Paste payload into active app via clipboard
    if (payload?.text) {
      clipboard.writeText(payload.text);
      tryPasteIntoActiveApp();
      // Notify main window the action was taken
      mainWindow?.webContents.send('demo:accepted', payload);
    }
  });
  ipcMain.handle('overlay:dismiss', () => hideOverlay());

  // AI settings
  ipcMain.handle('ai:getSettings', () => getSettings());
  ipcMain.handle('ai:setGeminiApiKey', (_evt, key) => setGeminiApiKey(key));
  ipcMain.handle('ai:clearGeminiApiKey', () => clearGeminiApiKey());
  ipcMain.handle('ai:setGeminiModel', (_evt, model) => setGeminiModel(model));
  ipcMain.handle('ai:getStatus', () => aiStatus);
  ipcMain.handle('ai:test', async (_evt, testText) => {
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
      return { ok: true, data };
    } catch (e) {
      return { ok: false, error: String(e?.message || 'Gemini error') };
    }
  });

  // Permissions
  ipcMain.handle('perm:get', () => getPermissions());
  ipcMain.handle('perm:setAllowedFolders', (_evt, folders) => setAllowedFolders(folders));
  ipcMain.handle('perm:setCalendarEnabled', (_evt, enabled) => setCalendarEnabled(enabled));

  ipcMain.handle('perm:pickFolders', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Allow FlowState to access folders',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (res.canceled) return { canceled: true, folders: [] };
    const r = setAllowedFolders(res.filePaths || []);
    return { canceled: false, folders: r.allowedFolders };
  });
}

// ─── TRAY ─────────────────────────────────────────────────────────────────────
function createTray() {
  let img = nativeImage.createFromDataURL(trayIconDataUrl());
  tray = new Tray(img);
  updateTrayTooltip();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open FlowState', click: () => mainWindow?.show() },
    { label: 'Mode: Always-on', type: 'checkbox', checked: appMode === 'always-on', click: () => mainWindow?.show() },
    { type: 'separator' },
    { label: 'Quit', click: () => app.exit(0) },
  ]));
  tray.on('click', () => mainWindow?.show());
}

// ─── APP LIFECYCLE ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  createMainWindow();
  createOverlayWindow();
  registerIpc();
  registerShortcut(registeredShortcut);

  try { createTray(); } catch { }
  updateTrayTooltip();

  app.on('activate', () => { if (!mainWindow) createMainWindow(); });
});

app.on('window-all-closed', (e) => e.preventDefault());
app.on('will-quit', () => { globalShortcut.unregisterAll(); stopMonitor(); });

// Single instance (packaged only). Dev workflows often spawn multiple electron
// processes; don't auto-quit in that case.
if (app.isPackaged) {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', () => mainWindow?.show());
  }
}
