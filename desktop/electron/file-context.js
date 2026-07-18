import fs from 'fs';
import path from 'path';

// Collect up to MAX_SCAN files during the walk, THEN sort by recency and
// keep MAX_KEEP. The old behavior capped DURING the walk (200, directory
// order) — big folders like Downloads got arbitrarily truncated and the
// files you asked about were often never even scanned.
const MAX_SCAN = 8000;
const MAX_KEEP = 1500;
const DEFAULT_DEPTH = 4;
const SKIP_EXTS = new Set(['.tmp', '.crdownload', '.partial', '.lnk', '.ini', '.sys', '.dll', '.exe', '.msi']);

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
      if (n === 'node_modules' || n === '.git' || n === 'appdata' || n === 'windows' || n.startsWith('.')) continue;
      walk(full, depth - 1, out, maxFiles);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (SKIP_EXTS.has(ext)) continue;
      const st = safeStat(full);
      if (!st) continue;
      out.push({
        path: full,
        name: e.name,
        ext,
        mtimeMs: st.mtimeMs || 0,
        size: st.size || 0,
      });
    }
  }
}

// Words that appear in normal prose but say nothing about WHICH file —
// matching on these produced random suggestions.
const STOPWORDS = new Set([
  'the', 'this', 'that', 'with', 'from', 'have', 'will', 'would', 'could',
  'should', 'please', 'send', 'sent', 'share', 'attach', 'upload', 'here',
  'there', 'about', 'need', 'want', 'give', 'take', 'make', 'made', 'them',
  'they', 'your', 'yours', 'mine', 'file', 'files', 'document', 'documents',
  'can', 'you', 'and', 'for', 'let', 'know', 'asap', 'today', 'now',
  'find', 'show', 'get', 'open', 'search', 'looking',
  'related', 'any', 'anything', 'something', 'stuff', 'one', 'ones',
  // 2-letter prose words (2-letter SUBJECT tokens like "os"/"ai" must survive)
  'me', 'to', 'in', 'of', 'on', 'at', 'is', 'it', 'be', 'we', 'do', 'my',
  'up', 'so', 'no', 'go', 'hi', 'ok', 'as', 'by', 'or', 'if', 'an', 'am',
]);

// Recency words are INTENT, not noise: "latest pdf" / "recent files" mean
// "sort by modified time", so they set a flag instead of vanishing.
const RECENCY_WORDS = new Set(['latest', 'recent', 'recently', 'newest', 'last']);

// App-name aliases → file extensions. "send the ai ppt" means *.pptx matching
// "ai", not a file literally named "ppt".
const EXT_ALIASES = {
  pdf: ['.pdf'],
  word: ['.docx', '.doc'], docx: ['.docx'], doc: ['.docx', '.doc'],
  ppt: ['.pptx', '.ppt'], pptx: ['.pptx'], powerpoint: ['.pptx', '.ppt'],
  presentation: ['.pptx', '.ppt'], slides: ['.pptx', '.ppt'], deck: ['.pptx', '.ppt'],
  excel: ['.xlsx', '.xls', '.csv'], xlsx: ['.xlsx'], xls: ['.xlsx', '.xls'],
  sheet: ['.xlsx', '.xls', '.csv'], spreadsheet: ['.xlsx', '.xls', '.csv'], csv: ['.csv'],
  webpage: ['.html', '.htm'], html: ['.html', '.htm'],
  markdown: ['.md'], note: ['.md', '.txt'], notes: ['.md', '.txt'],
  image: ['.png', '.jpg', '.jpeg', '.gif', '.webp'], photo: ['.png', '.jpg', '.jpeg'],
  screenshot: ['.png', '.jpg'], video: ['.mp4', '.mov', '.mkv'], zip: ['.zip', '.rar', '.7z'],
};

function tokenize(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[^a-z0-9._\s-]/g, ' ')
    .split(/\s+/)
    // single digits survive: "chapter 3" must keep the "3"
    .filter((w) => (w.length >= 2 || /^\d$/.test(w)) && !STOPWORDS.has(w))
    .slice(0, 12);
}

/** Split query tokens into {extFilter, terms, recency}: alias words become an
 * extension filter, recency words become a sort hint, the rest match names. */
export function parseQuery(queryText) {
  const extFilter = new Set();
  const terms = [];
  let recency = false;
  for (const t of tokenize(queryText)) {
    if (RECENCY_WORDS.has(t)) { recency = true; continue; }
    const exts = EXT_ALIASES[t];
    if (exts) exts.forEach((e) => extFilter.add(e));
    else terms.push(t);
  }
  return { extFilter, terms, recency };
}

/** True when a and b are within one edit (insert/delete/substitute) —
 * typo tolerance: "genetc" still finds "genetic_algo.pptx". */
function within1Edit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return within1Edit(b, a);
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length === b.length) { i++; j++; } // substitution
    else { j++; }                            // insertion in longer string
  }
  edits += (a.length - i) + (b.length - j);
  return edits <= 1;
}

/** Filename → comparable word tokens ("Genetic_Algo v2.pptx" → [genetic, algo, v2]) */
function nameTokens(name) {
  return name.toLowerCase().replace(/\.[a-z0-9]+$/, '').split(/[^a-z0-9]+/).filter(Boolean);
}

/** Slow part: walk allowed folders. Cache the result; call sparingly. */
export function scanFiles(allowedFolders) {
  const folders = Array.isArray(allowedFolders) ? allowedFolders : [];
  const files = [];
  for (const f of folders) {
    if (files.length >= MAX_SCAN) break;
    walk(f, DEFAULT_DEPTH, files, MAX_SCAN);
  }
  // Sort by recency AFTER collecting everything, then trim
  files.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));
  return files.slice(0, MAX_KEEP);
}

/** Cheap part: score an already-scanned file list against query text.
 * - Alias words ("ppt", "excel", "word") filter by extension.
 * - Filename matches dominate; only the immediate parent folder counts
 *   otherwise ("Engineering Books" in a path made everything "relevant").
 * Each result carries {reason, via} so the UI can say WHY it's suggested. */
export function scoreFiles(files, queryText) {
  const { extFilter, terms, recency } = parseQuery(queryText);
  if (!terms.length && !extFilter.size && !recency) return [];

  const candidates = extFilter.size
    ? files.filter((x) => extFilter.has(x.ext))
    : files;

  if (!terms.length) {
    // "recent files" with no type → plain most-recent list
    if (!extFilter.size) {
      return candidates.slice(0, 8).map((x) => ({
        ...x, nameScore: 0, score: 0.5, reason: 'recent', via: x.ext.slice(1),
      }));
    }
    // Type-only query ("find pdf or ppt") → recent files of those types,
    // round-robin across the requested extensions so "pdf or ppt" shows BOTH,
    // not just whichever type happens to be newest.
    const byExt = new Map();
    for (const x of candidates) {
      if (!byExt.has(x.ext)) byExt.set(x.ext, []);
      byExt.get(x.ext).push(x); // candidates are already mtime-sorted
    }
    const groups = [...byExt.values()];
    const mixed = [];
    for (let i = 0; mixed.length < 8; i++) {
      let took = false;
      for (const g of groups) {
        if (g[i]) { mixed.push(g[i]); took = true; if (mixed.length >= 8) break; }
      }
      if (!took) break;
    }
    return mixed.map((x) => ({ ...x, nameScore: 0, score: 0.5, reason: 'type', via: x.ext.slice(1) }));
  }

  const scored = candidates
    .map((x) => {
      const name = x.name.toLowerCase();
      const stem = name.replace(/\.[a-z0-9]+$/, '');
      const tokens = nameTokens(x.name);
      const parts = x.path.toLowerCase().split(/[\\/]/);
      const parent = parts.length >= 2 ? parts[parts.length - 2] : '';
      let nameScore = 0;
      let parentScore = 0;
      const hits = [];
      const fuzzyHits = [];
      for (const t of terms) {
        // Tiered: whole-name > exact word > substring > prefix/typo > folder
        if (stem === t) { nameScore += 3; hits.push(t); }
        else if (tokens.includes(t)) { nameScore += 2; hits.push(t); }
        else if (name.includes(t)) { nameScore += 1; hits.push(t); }
        else if (t.length >= 4 && tokens.some((k) =>
          k.startsWith(t) || (t.length >= 5 && within1Edit(t, k)))) {
          nameScore += 0.8; fuzzyHits.push(t);
        }
        else if (parent === t || parent.includes(t)) { parentScore += 1; }
      }
      // Every query word landed somewhere in the name → clearly THE file
      if (terms.length > 1 && hits.length + fuzzyHits.length === terms.length) nameScore += 0.5;
      // Matching the requested type is worth a bonus when terms also hit
      const typeBonus = extFilter.size && extFilter.has(x.ext) ? 0.5 : 0;
      const reason = hits.length ? 'name' : (fuzzyHits.length ? 'fuzzy' : (parentScore > 0 ? 'folder' : null));
      const via = hits.length ? hits.join(', ') : (fuzzyHits.length ? fuzzyHits.join(', ') : parent);
      return { ...x, nameScore, score: nameScore + parentScore * 0.5 + typeBonus, reason, via };
    })
    .filter((x) => x.nameScore > 0 || (x.score >= 0.5 && x.reason));

  // "latest genetic ppt" → among matches, newest first; otherwise best first
  scored.sort(recency
    ? (a, b) => (b.mtimeMs - a.mtimeMs) || (b.score - a.score)
    : (a, b) => (b.score - a.score) || (b.mtimeMs - a.mtimeMs));
  return scored.slice(0, 8);
}

export function getFileContext({ allowedFolders, queryText }) {
  const files = scanFiles(allowedFolders);
  return {
    allowedFolders: Array.isArray(allowedFolders) ? allowedFolders : [],
    recentFiles: files.slice(0, 12),
    matchedFiles: scoreFiles(files, queryText),
  };
}

