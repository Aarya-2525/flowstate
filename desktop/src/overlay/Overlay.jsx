import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

/* ── Icon configs per suggestion type ── */
const TYPE_CONFIG = {
  file:     { bg: 'linear-gradient(135deg,#ff6b6b,#ee5a24)', emoji: '📄', label: 'Suggested for you' },
  calendar: { bg: 'linear-gradient(135deg,#3b8bff,#5856d6)', emoji: '🗓️', label: 'Based on your calendar' },
  rewrite:  { bg: 'linear-gradient(135deg,#a78bfa,#7c3aed)', emoji: '✨', label: 'AI suggestion' },
  smartreply:{ bg: 'linear-gradient(135deg,#3ecf8e,#059669)', emoji: '💬', label: 'Smart reply' },
  search:   { bg: 'linear-gradient(135deg,#22c55e,#16a34a)', emoji: '🔎', label: 'Search suggestion' },
  focus:    { bg: 'linear-gradient(135deg,#f59e0b,#d97706)', emoji: '⏱️', label: 'Focus mode' },
  task:     { bg: 'linear-gradient(135deg,#60a5fa,#3b82f6)', emoji: '✅', label: 'Task suggestion' },
  decision: { bg: 'linear-gradient(135deg,#fb7185,#e11d48)', emoji: '⚖️', label: 'Decision support' },
};

function fmtSize(n) {
  if (!n) return '';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/* App-style colors + badge per file type */
const FILE_STYLES = {
  pdf:  { bg: 'linear-gradient(135deg,#ff6b6b,#d63031)', badge: 'PDF' },   // red — Acrobat
  pptx: { bg: 'linear-gradient(135deg,#ff9f43,#d35400)', badge: 'P' },     // orange — PowerPoint
  ppt:  { bg: 'linear-gradient(135deg,#ff9f43,#d35400)', badge: 'P' },
  xlsx: { bg: 'linear-gradient(135deg,#2ecc71,#1e7e34)', badge: 'X' },     // green — Excel
  xls:  { bg: 'linear-gradient(135deg,#2ecc71,#1e7e34)', badge: 'X' },
  csv:  { bg: 'linear-gradient(135deg,#2ecc71,#1e7e34)', badge: 'X' },
  docx: { bg: 'linear-gradient(135deg,#3b8bff,#1b4f9c)', badge: 'W' },     // blue — Word
  doc:  { bg: 'linear-gradient(135deg,#3b8bff,#1b4f9c)', badge: 'W' },
  md:   { bg: 'linear-gradient(135deg,#a78bfa,#6c3fd1)', badge: 'MD' },    // purple — Obsidian
  txt:  { bg: 'linear-gradient(135deg,#95a5a6,#5d6d7e)', badge: 'TXT' },
  html: { bg: 'linear-gradient(135deg,#1abc9c,#0e6655)', badge: '<>' },
  htm:  { bg: 'linear-gradient(135deg,#1abc9c,#0e6655)', badge: '<>' },
  png:  { bg: 'linear-gradient(135deg,#fd79a8,#c2185b)', badge: 'IMG' },
  jpg:  { bg: 'linear-gradient(135deg,#fd79a8,#c2185b)', badge: 'IMG' },
  jpeg: { bg: 'linear-gradient(135deg,#fd79a8,#c2185b)', badge: 'IMG' },
};
const FILE_STYLE_DEFAULT = { bg: 'linear-gradient(135deg,#95a5a6,#5d6d7e)', badge: '📄' };

function fileStyle(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  return FILE_STYLES[ext] || FILE_STYLE_DEFAULT;
}

/* Human hint: WHY is this file suggested */
function sourceHint(f) {
  switch (f.source) {
    case 'name':     return f.via ? `matches “${f.via}”` : 'file name match';
    case 'fuzzy':    return f.via ? `close match: “${f.via}”` : 'close name match';
    case 'folder':   return f.via ? `from ${f.via}/ folder` : 'folder match';
    case 'type':     return f.via ? `recent .${f.via}` : 'recent file of this type';
    case 'recent':   return 'recently modified';
    case 'graph':    return f.via ? `linked: ${f.via} · knowledge graph` : 'knowledge graph';
    case 'semantic': return 'similar content';
    default:         return '';
  }
}

const ROWS_COLLAPSED = 3;
const ROWS_EXPANDED = 8;

function heightFor(files, expanded) {
  const n = files?.length || 0;
  if (!n) return 170;
  const rows = Math.min(n, expanded ? ROWS_EXPANDED : ROWS_COLLAPSED);
  const showMore = !expanded && n > ROWS_COLLAPSED ? 34 : 0;
  return 92 + rows * 48 + showMore + 16;
}

export default function Overlay() {
  const [suggestion, setSuggestion] = useState(null);
  const [visible, setVisible] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cleanup = window.flowstateOverlay?.onSuggestion((data) => {
      setLoading(false);
      setAccepted(false);
      setExpanded(false);
      setSuggestion(data);
      setVisible(true);
    });
    const cleanupLoading = window.flowstateOverlay?.onLoading(() => {
      setSuggestion(null);
      setVisible(false);
      setLoading(true);
    });
    return () => { cleanup?.(); cleanupLoading?.(); };
  }, []);

  const showMore = () => {
    setExpanded(true);
    window.flowstateOverlay?.resize(heightFor(suggestion?.files, true));
  };

  const acceptFile = (file) => {
    if (accepted) return;
    setAccepted(true);
    window.flowstateOverlay?.accept({ text: file.path, type: 'file' });
    setTimeout(() => { setVisible(false); setSuggestion(null); }, 900);
  };

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleDismiss();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAccept();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, suggestion, accepted]);

  const handleAccept = () => {
    if (!suggestion || accepted) return;
    setAccepted(true);
    window.flowstateOverlay?.accept({ text: suggestion?.payload, type: suggestion?.type });
    setTimeout(() => { setVisible(false); setSuggestion(null); }, 900);
  };

  const handleDismiss = () => {
    setVisible(false);
    window.flowstateOverlay?.dismiss();
  };

  const cfg = suggestion ? (TYPE_CONFIG[suggestion.type] || TYPE_CONFIG.rewrite) : null;
  const confidence = suggestion ? Number(suggestion.confidence ?? 0) : 0;
  const intent = suggestion?.intent || (suggestion?.type ? String(suggestion.type) : '');

  return (
    <div style={{ width: '100%', height: '100%', background: 'transparent', padding: loading ? 0 : '12px' }}>
      {/* Loading orb: instant "FlowState heard you" signal while analysis runs */}
      <AnimatePresence>
        {loading && !visible && (
          <motion.div
            key="orb"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            style={{
              width: '100%', height: '100%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <motion.div
              animate={{ scale: [1, 1.15, 1], boxShadow: [
                '0 0 12px 2px rgba(255,140,56,0.45)',
                '0 0 22px 6px rgba(255,140,56,0.75)',
                '0 0 12px 2px rgba(255,140,56,0.45)',
              ] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                width: 26, height: 26, borderRadius: '50%',
                background: 'radial-gradient(circle at 35% 35%, #ffb347, #ff8c38 60%, #ff6010)',
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {visible && suggestion && (
          <motion.div
            key="card"
            initial={{ opacity: 0, y: 18, scale: 0.93 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            style={{
              background: 'rgba(13,13,20,0.92)',
              backdropFilter: 'blur(32px)',
              WebkitBackdropFilter: 'blur(32px)',
              borderRadius: 16,
              border: '1px solid rgba(255,255,255,0.09)',
              boxShadow: '0 8px 40px rgba(0,0,0,0.55), 0 0 0 0.5px rgba(255,255,255,0.04)',
              overflow: 'hidden',
              fontFamily: 'Inter, sans-serif',
              outline: 'none',
            }}
            tabIndex={0}
          >
            {/* Label row */}
            <div style={{ padding: '9px 14px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '0.7px' }}>
                {cfg.label}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.22)' }}>
                  {intent ? `${intent}` : 'Intent'} · {Math.round(confidence * 100)}%
                </span>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.22)' }}>
                  Enter to apply · Esc to dismiss
                </span>
                <button onClick={handleDismiss} style={{ background: 'none', border: 'none', cursor: 'pointer',
                  color: 'rgba(255,255,255,0.3)', fontSize: 16, lineHeight: 1, padding: '0 2px' }}>×</button>
              </div>
            </div>

            {/* File list variant: 3 rows + show more */}
            {suggestion.files?.length ? (
              <div style={{ padding: '8px 10px 10px' }}>
                {(expanded ? suggestion.files.slice(0, ROWS_EXPANDED) : suggestion.files.slice(0, ROWS_COLLAPSED)).map((f) => (
                  <motion.div
                    key={f.path}
                    onClick={() => acceptFile(f)}
                    whileHover={{ backgroundColor: 'rgba(255,255,255,0.06)' }}
                    whileTap={{ scale: 0.98 }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px',
                      borderRadius: 10, cursor: 'pointer', height: 48, boxSizing: 'border-box',
                    }}
                  >
                    <div style={{
                      width: 34, height: 34, borderRadius: 9, flexShrink: 0,
                      background: fileStyle(f.name).bg,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 10.5, fontWeight: 800, color: '#fff', letterSpacing: '0.3px',
                    }}>
                      {accepted ? '✓' : fileStyle(f.name).badge}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#e8e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {f.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.35)', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {fmtSize(f.size)}{sourceHint(f) ? ` · ${sourceHint(f)}` : ''}
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: '#ff8c38', flexShrink: 0 }}>
                      Attach →
                    </div>
                  </motion.div>
                ))}

                {!expanded && suggestion.files.length > ROWS_COLLAPSED && (
                  <motion.button
                    onClick={showMore}
                    whileHover={{ backgroundColor: 'rgba(255,255,255,0.07)' }}
                    style={{
                      width: '100%', marginTop: 4, padding: '7px 0', borderRadius: 9, border: 'none',
                      cursor: 'pointer', background: 'rgba(255,255,255,0.04)',
                      color: 'rgba(255,255,255,0.55)', fontSize: 11.5, fontWeight: 600,
                    }}
                  >
                    Show {suggestion.files.length - ROWS_COLLAPSED} more ▾
                  </motion.button>
                )}
              </div>
            ) : (
              /* Single-card variant (calendar / rewrite / smartreply / …) */
              <motion.div
                onClick={handleAccept}
                whileHover={{ backgroundColor: 'rgba(255,255,255,0.04)' }}
                whileTap={{ scale: 0.98 }}
                style={{ padding: '10px 14px 12px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
              >
                {/* Icon */}
                <div style={{
                  width: 42, height: 42, borderRadius: 11, flexShrink: 0,
                  background: cfg.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20
                }}>
                  {accepted ? '✓' : cfg.emoji}
                </div>

                {/* Text */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: '#e8e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {accepted ? 'Done!' : suggestion.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>
                    {accepted ? 'Copied to clipboard (paste into the app)' : (suggestion.subtitle || suggestion.rationale)}
                  </div>
                </div>

                {/* Action */}
                {!accepted && (
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#ff8c38', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {suggestion.action_label} →
                  </div>
                )}
              </motion.div>
            )}

            {/* Loading bar on accept */}
            <AnimatePresence>
              {accepted && (
                <motion.div
                  initial={{ width: '0%' }} animate={{ width: '100%' }}
                  transition={{ duration: 0.7, ease: 'easeInOut' }}
                  style={{ height: 2, background: 'linear-gradient(90deg,#ff8c38,#ffb347)', position: 'absolute', bottom: 0, left: 0 }}
                />
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
