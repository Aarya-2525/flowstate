import { app } from 'electron';
import fs from 'fs';
import path from 'path';

const FILE = 'flowstate-permissions.json';

function p() {
  return path.join(app.getPath('userData'), FILE);
}

function readRaw() {
  try {
    const fp = p();
    if (!fs.existsSync(fp)) return {};
    return JSON.parse(fs.readFileSync(fp, 'utf-8') || '{}') || {};
  } catch {
    return {};
  }
}

function writeRaw(obj) {
  try {
    const fp = p();
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, JSON.stringify(obj, null, 2), 'utf-8');
  } catch {
    // ignore
  }
}

export function getPermissions() {
  const raw = readRaw();
  return {
    allowedFolders: Array.isArray(raw.allowedFolders) ? raw.allowedFolders : [],
    calendarEnabled: Boolean(raw.calendarEnabled),
  };
}

export function setAllowedFolders(folders) {
  const raw = readRaw();
  raw.allowedFolders = Array.from(new Set((folders || []).map(String))).filter(Boolean);
  writeRaw(raw);
  return { ok: true, allowedFolders: raw.allowedFolders };
}

export function setCalendarEnabled(enabled) {
  const raw = readRaw();
  raw.calendarEnabled = Boolean(enabled);
  writeRaw(raw);
  return { ok: true, calendarEnabled: raw.calendarEnabled };
}

