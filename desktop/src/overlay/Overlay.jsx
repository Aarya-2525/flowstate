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

export default function Overlay() {
  const [suggestion, setSuggestion] = useState(null);
  const [visible, setVisible] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    const cleanup = window.flowstateOverlay?.onSuggestion((data) => {
      setAccepted(false);
      setSuggestion(data);
      setVisible(true);
    });
    return () => cleanup?.();
  }, []);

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
    <div style={{ width: '100%', height: '100%', background: 'transparent', padding: '12px' }}>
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

            {/* Card body */}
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
