/**
 * FlowState Monitor — Always-On mode
 *
 * Goal: detect the focused textbox across apps and trigger analysis only when
 * there is a meaningful pause in typing (non-intrusive).
 *
 * - On Windows: poll UI Automation (focused element + bounding rect + value).
 * - Else: fallback to clipboard polling (still useful as a demo).
 */

import { clipboard } from 'electron';
import { execFile } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isWindows = process.platform === 'win32';

let _intervalId = null;
let _lastText = '';
let _lastSource = '';
let _lastAnchor = null;
let _debounceTimer = null;

// Visibility rules: "appears only when relevant"
const POLL_MS = 350;
const PAUSE_MS = 520;
const MIN_CHARS = 6;

function clampRect(r) {
  if (!r) return null;
  const x = Number.isFinite(r.x) ? r.x : 0;
  const y = Number.isFinite(r.y) ? r.y : 0;
  const width = Number.isFinite(r.width) ? r.width : 0;
  const height = Number.isFinite(r.height) ? r.height : 0;
  return { x, y, width, height };
}

function pollWindowsFocusedElement() {
  const scriptPath = path.join(__dirname, 'uia-focus.ps1');
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
      ],
      { timeout: 250, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve(null);
        const out = String(stdout || '').trim();
        if (!out) return resolve(null);
        try {
          resolve(JSON.parse(out));
        } catch {
          resolve(null);
        }
      }
    );
  });
}

export function startMonitor(onTextDetected) {
  if (_intervalId) return;

  async function tick() {
    if (isWindows) {
      const focused = await pollWindowsFocusedElement();
      if (!focused?.ok) return;

      const text = String(focused.value || '').trim();
      const source = focused.app || focused.process || 'FocusedTextbox';
      const anchor = clampRect(focused.rect);

      // Only act when there is a pause and enough signal
      if (text.length >= MIN_CHARS && (text !== _lastText || source !== _lastSource)) {
        _lastText = text;
        _lastSource = source;
        _lastAnchor = anchor;
        clearTimeout(_debounceTimer);
        _debounceTimer = setTimeout(() => {
          onTextDetected(text, source, { anchor });
        }, PAUSE_MS);
      } else if (anchor) {
        // Keep anchor updated even if value is not readable
        _lastAnchor = anchor;
      }
      return;
    }

    // Cross-platform fallback: clipboard polling
    const text = clipboard.readText().trim();
    if (text && text !== _lastText && text.length >= MIN_CHARS) {
      _lastText = text;
      clearTimeout(_debounceTimer);
      _debounceTimer = setTimeout(() => {
        onTextDetected(text, 'Clipboard', { anchor: null });
      }, PAUSE_MS);
    }
  }

  _intervalId = setInterval(tick, POLL_MS);
  console.log(`[FlowState] Monitor started (${isWindows ? 'windows-uia' : 'clipboard'} mode)`);
}

export function stopMonitor() {
  if (_intervalId) {
    clearInterval(_intervalId);
    _intervalId = null;
  }
  clearTimeout(_debounceTimer);
  _debounceTimer = null;
  _lastText = '';
  _lastSource = '';
  _lastAnchor = null;
  console.log('[FlowState] Monitor stopped');
}
