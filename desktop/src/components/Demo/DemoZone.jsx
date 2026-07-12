import { useState, useRef, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const PRESET_MSGS = [
  { from: 'jane', text: "Hey! Could you put together the quarterly report again?", time: '9:23 AM' },
  { from: 'me',   text: "Wait, didn't I already make this file earlier?",           time: '9:25 AM' },
  { from: 'jane', text: "Oh right, but we need the updated version now",            time: '9:26 AM' },
  { from: 'me',   text: "Got it… I'll redo it, give me a few minutes 👍",           time: '9:28 AM' },
];

const PHASE2_MSG = { from: 'jane', text: "Thanks! Should we hold a meeting today at 4pm?", time: '' };
const PHASE3_MSG = { from: 'jane', text: "Perfect, I'll send a calendar invite! 🗓️",       time: '' };

function detectSuggestion(text) {
  const t = text.toLowerCase();
  if (t.includes('report') || t.includes('pdf') || t.includes('updated'))
    return { type: 'file',     emoji: '📄', title: 'Attach: report.pdf',        subtitle: 'Recently edited · 2.4 MB',  action_label: 'Attach',  payload: '__file__' };
  if (t.includes('busy at 4') || t.includes('4pm') || t.includes('busy') || t.includes('free at') || t.includes('available'))
    return { type: 'calendar', emoji: '🗓️', title: 'Suggest: 6–7 PM available', subtitle: 'Based on your calendar',    action_label: 'Insert',  payload: "I'm free 6–7 PM if that works!" };
  if (t.includes('write') || t.includes('draft') || t.includes('compose'))
    return { type: 'rewrite',  emoji: '✨', title: 'Improve this text',          subtitle: 'AI-powered rewrite ready',  action_label: 'Apply',   payload: null };
  return null;
}

function Bubble({ msg }) {
  const isMe = msg.from === 'me';
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      style={{ display: 'flex', flexDirection: 'column', alignItems: isMe ? 'flex-end' : 'flex-start', marginBottom: 6 }}
    >
      {msg.isFile ? (
        <div style={{ maxWidth: '70%', background: '#3b8bff', borderRadius: '18px 18px 4px 18px', padding: '10px 14px' }}>
          <div style={{ fontSize: 14, color: '#fff', marginBottom: 6 }}>updated report</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(255,255,255,0.15)', borderRadius: 10, padding: '8px 12px' }}>
            <div style={{ width: 34, height: 42, background: 'linear-gradient(135deg,#ff6b6b,#ee5a24)', borderRadius: 6,
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, color: '#fff' }}>PDF</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 500, color: '#fff' }}>report.pdf</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)' }}>2.4 MB · PDF Document</div>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ maxWidth: '72%', padding: '9px 14px',
          borderRadius: isMe ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
          background: isMe ? '#3b8bff' : '#2a2a3e', color: isMe ? '#fff' : '#e8e8f0', fontSize: 14.5, lineHeight: 1.4 }}>
          {msg.text}
        </div>
      )}
      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 3, paddingInline: 4 }}>{msg.time || ''}</span>
    </motion.div>
  );
}

function TypingDots() {
  return (
    <div style={{ display: 'flex', gap: 4, padding: '12px 16px', background: '#2a2a3e',
      borderRadius: '18px 18px 18px 4px', width: 'fit-content', marginBottom: 6 }}>
      {[0, 1, 2].map(i => (
        <motion.div key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: '#888' }}
          animate={{ y: [0, -6, 0], opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.2, ease: 'easeInOut' }} />
      ))}
    </div>
  );
}

function SuggestionCard({ suggestion, onAccept, onDismiss }) {
  const colors = {
    file:     'linear-gradient(135deg,#ff6b6b,#ee5a24)',
    calendar: 'linear-gradient(135deg,#3b8bff,#5856d6)',
    rewrite:  'linear-gradient(135deg,#a78bfa,#7c3aed)',
  };
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      style={{ padding: '6px 12px 8px' }}>
      <div style={{ fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.35)',
        textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6 }}>
        FlowState suggests
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <motion.div onClick={onAccept} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.97 }}
          style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 12, background: '#1e1e2e',
            border: '1px solid rgba(255,255,255,0.12)', borderRadius: 13,
            padding: '10px 14px', cursor: 'pointer', boxShadow: '0 2px 16px rgba(0,0,0,0.35)' }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0,
            background: colors[suggestion.type] || colors.rewrite,
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
            {suggestion.emoji}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: '#e8e8f0' }}>{suggestion.title}</div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>{suggestion.subtitle}</div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#ff8c38', flexShrink: 0 }}>
            {suggestion.action_label} →
          </div>
        </motion.div>
        <button onClick={onDismiss}
          style={{ background: 'none', border: 'none', cursor: 'pointer',
            color: 'rgba(255,255,255,0.25)', fontSize: 18, lineHeight: 1, padding: '0 4px', flexShrink: 0 }}>
          ×
        </button>
      </div>
      <div style={{ marginTop: 5, fontSize: 10.5, color: 'rgba(255,255,255,0.22)', paddingLeft: 2 }}>
        Enter to apply · Esc to dismiss
      </div>
    </motion.div>
  );
}

function now() {
  const d = new Date();
  let h = d.getHours(); const m = String(d.getMinutes()).padStart(2, '0');
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${m} ${ap}`;
}

export default function DemoZone() {
  const [messages,   setMessages]   = useState([]);
  const [input,      setInput]      = useState('');
  const [suggestion, setSuggestion] = useState(null);
  const [phase,      setPhase]      = useState(1);
  const [showTyping, setShowTyping] = useState(false);
  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);

  // Refs that survive re-renders — prevent StrictMode double-firing side effects
  const phase2Done = useRef(false);
  const phase3Done = useRef(false);

  /* ── Preset messages: cleanup cancels orphaned timers (fixes StrictMode duplicate) ── */
  useEffect(() => {
    const timers = PRESET_MSGS.map((m, i) =>
      setTimeout(() => setMessages(prev => {
        if (prev.some(x => x.text === m.text && x.from === m.from)) return prev;
        return [...prev, m];
      }), i * 120)
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  /* ── Scroll to bottom ── */
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, showTyping, suggestion]);

  /* ── Escape to dismiss suggestion ── */
  useEffect(() => {
    if (!suggestion) return;
    const onKey = (e) => { if (e.key === 'Escape') setSuggestion(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [suggestion]);

  /* ── Phase 2: Jane asks about meeting ──
     Side effects are OUTSIDE the setPhase updater to avoid StrictMode double-invoke */
  const triggerPhase2 = useCallback(() => {
    if (phase2Done.current) return;   // ref-guard: survives StrictMode
    phase2Done.current = true;
    setPhase(2);
    setTimeout(() => setShowTyping(true), 600);
    setTimeout(() => {
      setShowTyping(false);
      setMessages(prev => {
        if (prev.some(x => x.text === PHASE2_MSG.text)) return prev;
        return [...prev, { ...PHASE2_MSG, time: now() }];
      });
      setTimeout(() => inputRef.current?.focus(), 50);
    }, 2400);
  }, []);

  /* ── Phase 3: Jane confirms the meeting ── */
  const triggerPhase3 = useCallback(() => {
    if (phase3Done.current) return;
    phase3Done.current = true;
    setPhase(3);
    setTimeout(() => setShowTyping(true), 800);
    setTimeout(() => {
      setShowTyping(false);
      setMessages(prev => {
        if (prev.some(x => x.text === PHASE3_MSG.text)) return prev;
        return [...prev, { ...PHASE3_MSG, time: now() }];
      });
    }, 2400);
  }, []);

  /* ── Input: detect suggestion inline (no system overlay from demo) ── */
  const handleInput = useCallback((val) => {
    setInput(val);
    setSuggestion(detectSuggestion(val));
  }, []);

  /* ── Accept suggestion ── */
  const handleAccept = useCallback(() => {
    if (!suggestion) return;
    const sg = suggestion;
    setSuggestion(null);
    setInput('');

    if (sg.type === 'file') {
      setMessages(prev => [...prev, { from: 'me', isFile: true, time: now() }]);
      setTimeout(() => triggerPhase2(), 2500);
    } else if (sg.type === 'calendar') {
      // Auto-send the suggested reply immediately — no ambiguous pre-fill
      setMessages(prev => [...prev, { from: 'me', text: sg.payload, time: now() }]);
      setTimeout(() => triggerPhase3(), 1000);
    }
  }, [suggestion, triggerPhase2, triggerPhase3]);

  /* ── Send: if suggestion active → accept it; else send raw text ── */
  const handleSend = useCallback(() => {
    if (suggestion) { handleAccept(); return; }
    if (!input.trim()) return;
    const txt = input.trim();
    setMessages(prev => [...prev, { from: 'me', text: txt, time: now() }]);
    setInput('');
    setSuggestion(null);
    if (phase === 1) triggerPhase2();
  }, [input, phase, suggestion, handleAccept, triggerPhase2]);

  const placeholder = phase === 3
    ? 'Demo complete! Restart to replay.'
    : phase === 2
    ? 'Type "busy at 4" or "free" to reply…'
    : 'Type "updated report" to see FlowState…';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#0d0d18',
      borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.07)' }}>

      {/* Nav */}
      <div style={{ padding: '10px 16px', background: 'rgba(20,20,32,0.9)',
        borderBottom: '1px solid rgba(255,255,255,0.07)', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg,#667eea,#764ba2)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#fff' }}>J</div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#e8e8f0' }}>Jane (Colleague)</div>
          <div style={{ fontSize: 11, color: '#3ecf8e', display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#3ecf8e' }} /> Online
          </div>
        </div>
        <div style={{ marginLeft: 'auto', fontSize: 10, color: 'rgba(255,255,255,0.25)', fontStyle: 'italic' }}>
          {phase === 1 ? 'Try typing "updated report"' : phase === 2 ? 'Try "busy at 4" or "free"' : '✓ Demo complete'}
        </div>
      </div>

      {/* Chat */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.05)',
            padding: '3px 10px', borderRadius: 12 }}>Today</span>
        </div>
        {messages.map((m, i) => <Bubble key={i} msg={m} />)}
        {showTyping && <TypingDots />}
        <div ref={bottomRef} />
      </div>

      {/* Inline suggestion card */}
      <AnimatePresence>
        {suggestion && (
          <SuggestionCard
            suggestion={suggestion}
            onAccept={handleAccept}
            onDismiss={() => setSuggestion(null)}
          />
        )}
      </AnimatePresence>

      {/* Input */}
      <div style={{ padding: '8px 12px 10px', borderTop: '1px solid rgba(255,255,255,0.07)',
        background: 'rgba(20,20,32,0.9)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            ref={inputRef}
            value={input}
            onChange={e => handleInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder={placeholder}
            disabled={phase === 3}
            style={{ flex: 1, padding: '9px 14px', background: '#1e1e2e',
              border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20,
              color: phase === 3 ? 'rgba(255,255,255,0.3)' : '#e8e8f0',
              fontSize: 14, outline: 'none', fontFamily: 'Inter, sans-serif' }}
          />
          <motion.button
            onClick={handleSend}
            disabled={!input.trim() && !suggestion}
            whileTap={{ scale: 0.9 }}
            style={{ width: 36, height: 36, borderRadius: '50%', border: 'none',
              background: (input.trim() || suggestion) ? '#3b8bff' : 'rgba(59,139,255,0.25)',
              cursor: (input.trim() || suggestion) ? 'pointer' : 'default',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 0.2s', flexShrink: 0 }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M8 13V4M8 4L4 8M8 4l4 4" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </motion.button>
        </div>
      </div>
    </div>
  );
}
