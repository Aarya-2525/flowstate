import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';

const SETTINGS_FILE = 'flowstate-settings.json';

function settingsPath() {
  return path.join(app.getPath('userData'), SETTINGS_FILE);
}

function readRaw() {
  try {
    const p = settingsPath();
    if (!fs.existsSync(p)) return {};
    const txt = fs.readFileSync(p, 'utf-8');
    return JSON.parse(txt || '{}') || {};
  } catch {
    return {};
  }
}

function writeRaw(obj) {
  try {
    const p = settingsPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf-8');
  } catch {
    // ignore
  }
}

function encryptString(value) {
  if (!value) return null;
  try {
    if (!safeStorage.isEncryptionAvailable()) return { enc: false, value };
    const b = safeStorage.encryptString(value);
    return { enc: true, value: b.toString('base64') };
  } catch {
    return { enc: false, value };
  }
}

function decryptString(payload) {
  if (!payload) return '';
  if (typeof payload === 'string') return payload;
  try {
    if (payload.enc) {
      const b = Buffer.from(payload.value, 'base64');
      return safeStorage.decryptString(b);
    }
    return payload.value || '';
  } catch {
    return '';
  }
}

export function getSettings() {
  const raw = readRaw();
  return {
    geminiModel: raw.geminiModel || 'gemini-2.0-flash-lite',
    geminiApiKeyPresent: Boolean(raw.geminiApiKey && decryptString(raw.geminiApiKey)),
  };
}

export function getGeminiApiKey() {
  const raw = readRaw();
  return decryptString(raw.geminiApiKey);
}

export function setGeminiApiKey(apiKey) {
  const raw = readRaw();
  raw.geminiApiKey = encryptString(String(apiKey || '').trim());
  writeRaw(raw);
  return { ok: true };
}

export function clearGeminiApiKey() {
  const raw = readRaw();
  delete raw.geminiApiKey;
  writeRaw(raw);
  return { ok: true };
}

export function getGeminiModel() {
  const raw = readRaw();
  return raw.geminiModel || 'gemini-2.0-flash-lite';
}

export function setGeminiModel(model) {
  const raw = readRaw();
  raw.geminiModel = String(model || '').trim() || 'gemini-1.5-flash';
  writeRaw(raw);
  return { ok: true, geminiModel: raw.geminiModel };
}

