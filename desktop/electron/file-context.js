import fs from 'fs';
import path from 'path';

const DEFAULT_MAX_FILES = 200;
const DEFAULT_DEPTH = 3;

function safeStat(fp) {
  try { return fs.statSync(fp); } catch { return null; }
}

function walk(dir, depth, out, maxFiles) {
  if (out.length >= maxFiles) return;
  if (depth < 0) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }

  for (const e of entries) {
    if (out.length >= maxFiles) return;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      // Skip noisy/system folders
      const n = e.name.toLowerCase();
      if (n === 'node_modules' || n === '.git' || n === 'appdata' || n === 'windows') continue;
      walk(full, depth - 1, out, maxFiles);
    } else if (e.isFile()) {
      const st = safeStat(full);
      if (!st) continue;
      out.push({
        path: full,
        name: e.name,
        ext: path.extname(e.name).toLowerCase(),
        mtimeMs: st.mtimeMs || 0,
        size: st.size || 0,
      });
    }
  }
}

function tokenize(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[^a-z0-9._\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10);
}

export function getFileContext({ allowedFolders, queryText }) {
  const folders = Array.isArray(allowedFolders) ? allowedFolders : [];
  const files = [];

  for (const f of folders) {
    if (files.length >= DEFAULT_MAX_FILES) break;
    walk(f, DEFAULT_DEPTH, files, DEFAULT_MAX_FILES);
  }

  files.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));
  const recent = files.slice(0, 12);

  const terms = tokenize(queryText);
  const scored = files
    .map((x) => {
      const hay = `${x.name} ${x.path}`.toLowerCase();
      let score = 0;
      for (const t of terms) if (hay.includes(t)) score += 1;
      return { ...x, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => (b.score - a.score) || (b.mtimeMs - a.mtimeMs))
    .slice(0, 8);

  return {
    allowedFolders: folders,
    recentFiles: recent,
    matchedFiles: scored,
  };
}

