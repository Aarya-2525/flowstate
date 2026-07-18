/**
 * FlowState Monitor — Always-On mode
 *
 * Goal: detect the focused textbox across apps and trigger analysis only when
 * there is a meaningful pause in typing (non-intrusive).
 *
 * Windows: ONE persistent PowerShell process runs uia-focus.ps1 in -Loop mode
 * and streams a JSON line whenever the focused element/value changes.
 * (Spawning powershell.exe per poll was broken: cold-start ~300ms exceeded the
 * poll interval, so most probes were killed before producing output.)
 *
 * Other platforms: clipboard polling fallback.
 */

import { clipboard } from 'electron';
import { spawn, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isWindows = process.platform === 'win32';

// Native Rust probe (~30-100ms) preferred; PowerShell script is the fallback
// (~800ms cold start per invocation).
const RUST_PROBE = path.join(__dirname, '..', 'backend', 'native', 'uia-probe', 'target', 'release', 'uia-probe.exe');
const hasRustProbe = () => { try { return fs.existsSync(RUST_PROBE); } catch { return false; } };

const POLL_MS = 350;      // UIA probe interval inside the persistent process
const PAUSE_MS = 900;     // typing pause before we analyze
const MIN_CHARS = 6;
const RESTART_DELAY_MS = 3000;

let _psProc = null;
let _clipInterval = null;
let _debounceTimer = null;
let _lastText = '';
let _lastSource = '';
let _stopped = true;
let _onText = null;

// Processes we never capture from (self, terminals, password managers)
const IGNORED_PROCESSES = new Set([
  'electron', 'flowstate',
  'keepass', 'keepassxc', '1password', 'bitwarden',
]);

// Element names that are navigation chrome, not user prose
// (browser address bars, search fields) — suggestions there are noise.
const IGNORED_ELEMENT_NAMES = /address|search|url|omnibox|find in page/i;

// Values that look like URLs/paths rather than typed prose
const URL_LIKE = /^(https?:\/\/|www\.|file:\/\/|[a-z]:\\)/i;

function clampRect(r) {
  if (!r) return null;
  const x = Number.isFinite(r.x) ? r.x : 0;
  const y = Number.isFinite(r.y) ? r.y : 0;
  const width = Number.isFinite(r.width) ? r.width : 0;
  const height = Number.isFinite(r.height) ? r.height : 0;
  return { x, y, width, height };
}

function acceptFocusEvent(evt) {
  if (!evt?.ok || !evt.readable) return null;
  const proc = String(evt.process || '').toLowerCase();
  if (IGNORED_PROCESSES.has(proc)) return null;
  if (IGNORED_ELEMENT_NAMES.test(String(evt.name || ''))) return null;

  const text = String(evt.value || '').trim();
  if (URL_LIKE.test(text)) return null;
  if (text.length < MIN_CHARS) return null;

  const title = String(evt.title || '').trim();
  return {
    text,
    source: evt.app || evt.process || 'FocusedTextbox',
    title,
    anchor: clampRect(evt.rect),
  };
}

function handleFocusEvent(evt) {
  const hit = acceptFocusEvent(evt);
  if (!hit) return;

  if (hit.text !== _lastText || hit.source !== _lastSource) {
    _lastText = hit.text;
    _lastSource = hit.source;
    clearTimeout(_debounceTimer);
    _debounceTimer = setTimeout(() => {
      _onText?.(hit.text, hit.source, { anchor: hit.anchor, title: hit.title });
    }, PAUSE_MS);
  }
}

function startWindowsStream() {
  if (hasRustProbe()) {
    _psProc = spawn(RUST_PROBE, ['--loop', '--interval-ms', String(POLL_MS)], { windowsHide: true });
  } else {
    const scriptPath = path.join(__dirname, 'uia-focus.ps1');
    _psProc = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Loop', '-IntervalMs', String(POLL_MS)],
      { windowsHide: true }
    );
  }

  let buf = '';
  _psProc.stdout.on('data', (chunk) => {
    buf += chunk.toString();
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { handleFocusEvent(JSON.parse(line)); } catch { /* partial/garbled line */ }
    }
  });

  _psProc.on('exit', () => {
    _psProc = null;
    if (!_stopped) {
      // Crashed or killed externally — restart after a short delay
      setTimeout(() => { if (!_stopped) startWindowsStream(); }, RESTART_DELAY_MS);
    }
  });
  _psProc.on('error', () => { _psProc = null; });
}

function startClipboardFallback() {
  _clipInterval = setInterval(() => {
    const text = clipboard.readText().trim();
    if (text && text !== _lastText && text.length >= MIN_CHARS) {
      _lastText = text;
      clearTimeout(_debounceTimer);
      _debounceTimer = setTimeout(() => {
        _onText?.(text, 'Clipboard', { anchor: null });
      }, PAUSE_MS);
    }
  }, POLL_MS);
}

export function startMonitor(onTextDetected) {
  if (!_stopped) return;
  _stopped = false;
  _onText = onTextDetected;

  if (isWindows) startWindowsStream();
  else startClipboardFallback();

  console.log(`[FlowState] Monitor started (${isWindows ? 'windows-uia-stream' : 'clipboard'} mode)`);
}

export function stopMonitor() {
  _stopped = true;
  if (_psProc) {
    try { _psProc.kill(); } catch { }
    _psProc = null;
  }
  if (_clipInterval) { clearInterval(_clipInterval); _clipInterval = null; }
  clearTimeout(_debounceTimer);
  _debounceTimer = null;
  _lastText = '';
  _lastSource = '';
  _onText = null;
  console.log('[FlowState] Monitor stopped');
}

/**
 * One-shot probe of the currently focused textbox (used by shortcut mode).
 * Resolves to { text, source, anchor } or null.
 */
export function probeFocusedTextbox(timeoutMs = 2500) {
  if (!isWindows) return Promise.resolve(null);
  const useRust = hasRustProbe();
  const cmd = useRust ? RUST_PROBE : 'powershell.exe';
  const args = useRust
    ? []
    : ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'uia-focus.ps1')];
  return new Promise((resolve) => {
    execFile(
      cmd, args,
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve(null);
        try {
          const evt = JSON.parse(String(stdout || '').trim());
          resolve(acceptFocusEvent(evt));
        } catch {
          resolve(null);
        }
      }
    );
  });
}
