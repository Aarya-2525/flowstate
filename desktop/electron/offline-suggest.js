// ─── OFFLINE SUGGESTION ENGINE ───────────────────────────────────────────────
// Everything here works with NO network, NO backend, NO API key: typed text +
// the cached folder scan in, a ready-to-show suggestion out. This is the tier
// that must always work; AI (ai-suggest.js) only handles what this can't.
import { parseQuery } from './file-context.js';

// Words that signal "the user wants a file" even when the name match is weak.
const FILE_HINT = /\b(attach|send|share|upload|file|files|report|notes|book|chapter|assignment|paper|slides|document|docs|homework|resume|cv|invoice|worksheet|syllabus)\b/i;

/**
 * Build a file-attach suggestion from local matching alone.
 * Returns null when local signals aren't strong enough — the caller may then
 * fall through to the AI tier (if the user enabled it).
 */
export function offlineSuggest(text, fileCtx) {
  const matches = fileCtx?.matchedFiles || [];
  if (!matches.length) return null;

  const { extFilter, terms, recency } = parseQuery(text);
  const top = matches[0];

  const strongName = (top.nameScore || 0) >= 2;
  const typeIntent = extFilter.size > 0;
  // Weak matches need EXPLICIT file intent (type words, recency words, or
  // attach/send/... verbs) — this is what keeps random suggestions out.
  const weakOk = (top.score || 0) >= 0.5 && (typeIntent || recency || FILE_HINT.test(text));
  if (!strongName && !weakOk) return null;

  let subtitle = 'Matched from your folders';
  if (strongName && top.via) subtitle = `Matches “${top.via}”`;
  else if (typeIntent) subtitle = `Recent ${[...extFilter].map((e) => e.slice(1)).join(' / ')} files`;
  else if (recency) subtitle = 'Your most recent files';

  return {
    type: 'file',
    confidence: strongName ? 0.85 : 0.72,
    intent: 'attach-file',
    title: 'Attach a file',
    subtitle,
    action_label: 'Attach',
    payload: top.path,
    engine: 'offline', // provenance: this suggestion never touched a model
    files: matches.slice(0, 8).map((f) => ({
      name: f.name,
      path: f.path,
      size: f.size,
      source: f.reason || 'name', // 'name' | 'fuzzy' | 'folder' | 'type' | 'recent'
      via: f.via || '',
    })),
  };
}
