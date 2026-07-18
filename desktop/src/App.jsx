import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Shield, Zap, Files, Calendar, MessageSquare, Keyboard, Radio, Minus, X, ChevronRight } from 'lucide-react';
import DemoZone from './components/Demo/DemoZone';

const SHORTCUTS = ['Ctrl+Shift+Space', 'Ctrl+Space', 'Ctrl+Shift+F', 'Ctrl+`', 'Alt+F'];

const CONNECTED_APPS = [
  { id: 'files', icon: Files, label: 'Recent Files', sub: 'Documents, Downloads, Desktop', color: '#ff8c38', connected: true },
  { id: 'calendar', icon: Calendar, label: 'Calendar', sub: '3 events today', color: '#3b8bff', connected: true },
  { id: 'slack', icon: MessageSquare, label: 'Slack', sub: 'Connect to enable', color: '#a78bfa', connected: false },
];

function Tag({ children, active, onClick }) {
  return (
    <motion.button onClick={onClick} whileTap={{ scale: 0.97 }}
      style={{
        padding: '7px 14px', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', border: 'none',
        background: active ? 'rgba(255,140,56,0.15)' : 'rgba(255,255,255,0.05)',
        color: active ? '#ff8c38' : 'rgba(255,255,255,0.5)',
        outline: active ? '1px solid rgba(255,140,56,0.3)' : '1px solid transparent',
        transition: 'all 0.15s ease'
      }}>
      {children}
    </motion.button>
  );
}

export default function App() {
  const [mode, setMode] = useState('shortcut');
  const [shortcut, setShortcut] = useState('Ctrl+Shift+Space');
  const [tab, setTab] = useState('demo'); // 'demo' | 'settings'
  const [aiSettings, setAiSettings] = useState({ geminiModel: 'gemini-1.5-flash', geminiApiKeyPresent: false });
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [apiKeyStatus, setApiKeyStatus] = useState(null); // 'saved' | 'cleared'
  const [perms, setPerms] = useState({ allowedFolders: [], calendarEnabled: false });
  const [permStatus, setPermStatus] = useState(null);
  const [aiStatus, setAiStatus] = useState({ calls: 0, lastCallAt: null, lastOk: null, lastError: null, lastModel: 'gemini-1.5-flash' });
  const [testPrompt, setTestPrompt] = useState('do you have papers on ai or any reports?');
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    window.flowstate?.getMode?.().then(m => m && setMode(m));
    window.flowstate?.getShortcut?.().then(s => s && setShortcut(s));
    // If the requested combo is held by another app, main registers a fallback
    const off = window.flowstate?.onShortcutChanged?.(({ actual }) => actual && setShortcut(actual));
    return () => off?.();
  }, []);

  useEffect(() => {
    window.flowstate?.getAiSettings?.().then(s => s && setAiSettings(s));
    window.flowstate?.getPermissions?.().then(p => p && setPerms(p));
    window.flowstate?.getAiStatus?.().then(s => s && setAiStatus(s));
  }, []);

  const handleModeChange = (m) => {
    setMode(m);
    window.flowstate?.setMode?.(m);
  };

  const handleShortcutChange = (s) => {
    setShortcut(s);
    window.flowstate?.setShortcut?.(s);
  };

  const refreshAiSettings = async () => {
    const s = await window.flowstate?.getAiSettings?.();
    if (s) setAiSettings(s);
    const st = await window.flowstate?.getAiStatus?.();
    if (st) setAiStatus(st);
  };

  const saveApiKey = async () => {
    setApiKeyStatus(null);
    await window.flowstate?.setGeminiApiKey?.(apiKeyDraft);
    setApiKeyDraft('');
    setApiKeyStatus('saved');
    await refreshAiSettings();
    setTimeout(() => setApiKeyStatus(null), 1800);
  };

  const clearApiKey = async () => {
    setApiKeyStatus(null);
    await window.flowstate?.clearGeminiApiKey?.();
    setApiKeyStatus('cleared');
    await refreshAiSettings();
    setTimeout(() => setApiKeyStatus(null), 1800);
  };

  const changeModel = async (m) => {
    await window.flowstate?.setGeminiModel?.(m);
    await refreshAiSettings();
  };

  const runGeminiTest = async () => {
    setTestResult(null);
    const res = await window.flowstate?.testGemini?.(testPrompt);
    setTestResult(res);
    const st = await window.flowstate?.getAiStatus?.();
    if (st) setAiStatus(st);
  };

  const refreshPerms = async () => {
    const p = await window.flowstate?.getPermissions?.();
    if (p) setPerms(p);
  };

  const pickFolders = async () => {
    setPermStatus(null);
    const res = await window.flowstate?.pickFolders?.();
    if (!res || res.canceled) return;
    setPermStatus('folders-set');
    await refreshPerms();
    setTimeout(() => setPermStatus(null), 1800);
  };

  const toggleCalendar = async () => {
    setPermStatus(null);
    await window.flowstate?.setCalendarEnabled?.(!perms.calendarEnabled);
    setPermStatus('calendar-updated');
    await refreshPerms();
    setTimeout(() => setPermStatus(null), 1800);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0d0d14', color: '#e8e8f0', fontFamily: 'Inter, sans-serif', overflow: 'hidden' }}>

      {/* ── Title bar ── */}
      <div style={{
        display: 'flex', alignItems: 'center', padding: '12px 18px', flexShrink: 0,
        borderBottom: '1px solid rgba(255,255,255,0.06)', WebkitAppRegion: 'drag'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 8, background: 'linear-gradient(135deg,#ff8c38,#ff6010)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14
          }}>⚡</div>
          <span style={{ fontSize: 14, fontWeight: 700, letterSpacing: '-0.3px' }}>FlowState</span>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginLeft: 2, fontWeight: 400 }}>Active Plugin</span>
        </div>

        <div style={{ flex: 1 }} />

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 2, background: 'rgba(255,255,255,0.05)', borderRadius: 9, padding: 3, WebkitAppRegion: 'no-drag' }}>
          {['demo', 'settings'].map(t => (
            <button key={t} onClick={() => setTab(t)}
              style={{
                padding: '5px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 500,
                background: tab === t ? 'rgba(255,255,255,0.1)' : 'transparent',
                color: tab === t ? '#e8e8f0' : 'rgba(255,255,255,0.4)', transition: 'all 0.15s'
              }}>
              {t === 'demo' ? 'Live Demo' : 'Settings'}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 4, marginLeft: 12, WebkitAppRegion: 'no-drag' }}>
          <button onClick={() => window.flowstate?.minimize?.()} style={winBtn}><Minus size={12} /></button>
          <button onClick={() => window.flowstate?.close?.()} style={winBtn}><X size={12} /></button>
        </div>
      </div>

      {/* ── Content ── */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <AnimatePresence mode="wait">

          {/* DEMO TAB */}
          {tab === 'demo' && (
            <motion.div key="demo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              style={{ flex: 1, display: 'flex', gap: 0, overflow: 'hidden' }}>

              {/* Left — context panel */}
              <div style={{ width: 220, borderRight: '1px solid rgba(255,255,255,0.06)', padding: 18, display: 'flex', flexDirection: 'column', gap: 20, flexShrink: 0, overflowY: 'auto' }}>
                <div>
                  <div style={sectionLabel}>Context Sources</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                    {CONNECTED_APPS.map(app => {
                      const Icon = app.icon;
                      return (
                        <div key={app.id} style={{
                          display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px',
                          background: 'rgba(255,255,255,0.04)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)'
                        }}>
                          <div style={{
                            width: 28, height: 28, borderRadius: 7, background: app.connected ? `${app.color}22` : 'rgba(255,255,255,0.05)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center'
                          }}>
                            <Icon size={14} color={app.connected ? app.color : 'rgba(255,255,255,0.25)'} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 500, color: app.connected ? '#e8e8f0' : 'rgba(255,255,255,0.4)' }}>{app.label}</div>
                            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{app.sub}</div>
                          </div>
                          <div style={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, background: app.connected ? '#3ecf8e' : 'rgba(255,255,255,0.15)' }} />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={sectionLabel}>Active Mode</div>
                  <div style={{ marginTop: 8, padding: '10px 12px', background: 'rgba(255,140,56,0.08)', borderRadius: 10, border: '1px solid rgba(255,140,56,0.2)' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#ff8c38' }}>{mode === 'always-on' ? '● Always On' : '⌨ Shortcut'}</div>
                    <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.4)', marginTop: 3 }}>
                      {mode === 'always-on' ? 'Monitoring focused textbox (Windows UIA)' : shortcut}
                    </div>
                  </div>
                </div>

                <div>
                  <div style={sectionLabel}>How it works</div>
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {[
                      { n: 1, text: 'Type in any textbox' },
                      { n: 2, text: 'FlowState reads context' },
                      { n: 3, text: 'Suggestion card appears' },
                      { n: 4, text: 'Click to apply instantly' },
                    ].map(s => (
                      <div key={s.n} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{
                          width: 18, height: 18, borderRadius: '50%', background: 'rgba(255,140,56,0.15)',
                          fontSize: 10, fontWeight: 700, color: '#ff8c38', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                        }}>{s.n}</div>
                        <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', lineHeight: 1.3 }}>{s.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right — demo chat */}
              <div style={{ flex: 1, padding: 16, overflow: 'hidden' }}>
                <DemoZone />
              </div>
            </motion.div>
          )}

          {/* SETTINGS TAB */}
          {tab === 'settings' && (
            <motion.div key="settings" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 24 }}>

              {/* Trigger Mode */}
              <section>
                <div style={sectionLabel}>Trigger Mode</div>
                <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                  {[
                    { id: 'shortcut', Icon: Keyboard, title: 'Keyboard Shortcut', desc: 'Press shortcut to analyze clipboard & show suggestion' },
                    { id: 'always-on', Icon: Radio, title: 'Always On', desc: 'Continuously monitors clipboard for context changes' },
                  ].map(({ id, Icon, title, desc }) => (
                    <motion.button key={id} onClick={() => handleModeChange(id)} whileTap={{ scale: 0.98 }}
                      style={{
                        flex: 1, padding: 16, borderRadius: 12, border: 'none', cursor: 'pointer', textAlign: 'left',
                        background: mode === id ? 'rgba(255,140,56,0.1)' : 'rgba(255,255,255,0.04)',
                        outline: mode === id ? '1.5px solid rgba(255,140,56,0.35)' : '1px solid rgba(255,255,255,0.07)',
                        transition: 'all 0.2s ease'
                      }}>
                      <Icon size={20} color={mode === id ? '#ff8c38' : 'rgba(255,255,255,0.3)'} />
                      <div style={{ marginTop: 10, fontSize: 13.5, fontWeight: 600, color: mode === id ? '#ff8c38' : '#e8e8f0' }}>{title}</div>
                      <div style={{ marginTop: 4, fontSize: 12, color: 'rgba(255,255,255,0.4)', lineHeight: 1.4 }}>{desc}</div>
                    </motion.button>
                  ))}
                </div>
              </section>

              {/* Shortcut picker */}
              {mode === 'shortcut' && (
                <section>
                  <div style={sectionLabel}>Keyboard Shortcut</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                    {SHORTCUTS.map(s => <Tag key={s} active={shortcut === s} onClick={() => handleShortcutChange(s)}>{s}</Tag>)}
                  </div>
                </section>
              )}

              {/* Connected apps */}
              <section>
                <div style={sectionLabel}>Context Sources</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                  {CONNECTED_APPS.map(app => {
                    const Icon = app.icon;
                    return (
                      <div key={app.id} style={{
                        display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px',
                        background: 'rgba(255,255,255,0.04)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.07)'
                      }}>
                        <div style={{
                          width: 36, height: 36, borderRadius: 9, background: `${app.color}20`,
                          display: 'flex', alignItems: 'center', justifyContent: 'center'
                        }}>
                          <Icon size={18} color={app.color} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 500 }}>{app.label}</div>
                          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>{app.sub}</div>
                        </div>
                        <div style={{
                          fontSize: 12, fontWeight: 500, color: app.connected ? '#3ecf8e' : '#ff8c38', padding: '5px 12px',
                          background: app.connected ? 'rgba(62,207,142,0.1)' : 'rgba(255,140,56,0.1)', borderRadius: 20,
                          cursor: 'pointer', border: 'none'
                        }}>
                          {app.connected ? 'Connected' : 'Connect'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Permissions */}
              <section>
                <div style={sectionLabel}>Permissions</div>
                <div style={{ marginTop: 10, padding: '14px 16px', background: 'rgba(255,255,255,0.04)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.07)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>File access (user-approved folders)</div>
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 4, lineHeight: 1.35 }}>
                        FlowState will only scan folders you explicitly allow, and uses that to suggest attachments / find documents.
                      </div>
                      <div style={{ marginTop: 8, fontSize: 12, color: 'rgba(255,255,255,0.35)' }}>
                        Allowed: {perms.allowedFolders?.length ? `${perms.allowedFolders.length} folder(s)` : 'None'}
                      </div>
                    </div>
                    <motion.button
                      onClick={pickFolders}
                      whileTap={{ scale: 0.98 }}
                      style={{ padding: '10px 14px', borderRadius: 10, border: 'none', cursor: 'pointer', background: 'rgba(255,140,56,0.14)', color: '#ff8c38', fontWeight: 700, fontSize: 12.5, flexShrink: 0 }}
                    >
                      Choose folders
                    </motion.button>
                  </div>

                  <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>Calendar (demo toggle)</div>
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 4, lineHeight: 1.35 }}>
                        This is a placeholder for your real calendar connector. For now we only pass “enabled/disabled” into the AI.
                      </div>
                    </div>
                    <motion.button
                      onClick={toggleCalendar}
                      whileTap={{ scale: 0.98 }}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: 'none',
                        cursor: 'pointer',
                        background: perms.calendarEnabled ? 'rgba(62,207,142,0.14)' : 'rgba(255,255,255,0.06)',
                        color: perms.calendarEnabled ? '#3ecf8e' : 'rgba(255,255,255,0.35)',
                        fontWeight: 700,
                        fontSize: 12.5,
                        flexShrink: 0,
                      }}
                    >
                      {perms.calendarEnabled ? 'Enabled' : 'Disabled'}
                    </motion.button>
                  </div>

                  {permStatus && (
                    <div style={{ marginTop: 10, fontSize: 12, color: '#3ecf8e' }}>
                      Updated
                    </div>
                  )}
                </div>
              </section>

              {/* AI Model */}
              <section>
                <div style={sectionLabel}>AI Model</div>
                <div style={{ marginTop: 10, padding: '14px 16px', background: 'rgba(255,255,255,0.04)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.07)' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>Gemini (API)</span>
                        <span style={{ fontSize: 10, background: 'rgba(255,140,56,0.12)', color: '#ff8c38', padding: '2px 8px', borderRadius: 20 }}>
                          Cloud · Demo
                        </span>
                        <span style={{ fontSize: 10, color: aiSettings.geminiApiKeyPresent ? '#3ecf8e' : 'rgba(255,255,255,0.35)' }}>
                          {aiSettings.geminiApiKeyPresent ? 'API key set' : 'API key missing'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 6, lineHeight: 1.35 }}>
                        FlowState uses your Gemini API key to generate contextual suggestions from whatever app textbox you’re typing in.
                      </div>
                    </div>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: aiSettings.geminiApiKeyPresent ? '#3ecf8e' : 'rgba(255,255,255,0.18)', marginTop: 6 }} />
                  </div>

                  <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                      Model
                    </div>
                    <select
                      value={aiSettings.geminiModel || 'gemini-1.5-flash'}
                      onChange={(e) => changeModel(e.target.value)}
                      style={{
                        background: 'rgba(0,0,0,0.25)',
                        color: '#e8e8f0',
                        border: '1px solid rgba(255,255,255,0.10)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        fontSize: 12.5,
                        outline: 'none',
                      }}
                    >
                      <option value="gemini-1.5-flash">gemini-1.5-flash ✓ Free tier · recommended</option>
                      <option value="gemini-1.5-flash-8b">gemini-1.5-flash-8b ✓ Free tier · fastest</option>
                      <option value="gemini-2.0-flash-lite">gemini-2.0-flash-lite ✓ Free tier · newest lite</option>
                      <option value="gemini-2.5-flash">gemini-2.5-flash · stronger reasoning</option>
                      <option value="gemini-1.5-pro">gemini-1.5-pro · best quality (limited free)</option>
                    </select>
                  </div>

                  <div style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 260 }}>
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                        API key
                      </div>
                      <input
                        value={apiKeyDraft}
                        onChange={(e) => setApiKeyDraft(e.target.value)}
                        placeholder="Paste your Gemini API key (stored encrypted locally)"
                        type="password"
                        style={{
                          marginTop: 8,
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'rgba(0,0,0,0.25)',
                          border: '1px solid rgba(255,255,255,0.10)',
                          color: '#e8e8f0',
                          outline: 'none',
                          fontSize: 13,
                        }}
                      />
                      <div style={{ marginTop: 6, fontSize: 11.5, color: 'rgba(255,255,255,0.33)', lineHeight: 1.35 }}>
                        Free tier is great for demos, but per Gemini API terms, free-tier content may be used to improve products. For privacy demos, upgrade to paid later.
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <motion.button
                        onClick={saveApiKey}
                        disabled={!apiKeyDraft.trim()}
                        whileTap={{ scale: apiKeyDraft.trim() ? 0.98 : 1 }}
                        style={{
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: 'none',
                          cursor: apiKeyDraft.trim() ? 'pointer' : 'default',
                          background: apiKeyDraft.trim() ? 'rgba(59,139,255,0.20)' : 'rgba(255,255,255,0.06)',
                          color: apiKeyDraft.trim() ? '#7fb2ff' : 'rgba(255,255,255,0.25)',
                          fontWeight: 600,
                          fontSize: 12.5,
                        }}
                      >
                        Save
                      </motion.button>
                      <motion.button
                        onClick={clearApiKey}
                        whileTap={{ scale: 0.98 }}
                        style={{
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: 'none',
                          cursor: 'pointer',
                          background: 'rgba(255,107,107,0.14)',
                          color: '#ff6b6b',
                          fontWeight: 600,
                          fontSize: 12.5,
                        }}
                      >
                        Clear
                      </motion.button>
                      {apiKeyStatus && (
                        <span style={{ fontSize: 12, color: apiKeyStatus === 'saved' ? '#3ecf8e' : 'rgba(255,255,255,0.35)' }}>
                          {apiKeyStatus === 'saved' ? 'Saved' : 'Cleared'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.38)' }}>
                        Session calls: <span style={{ color: '#e8e8f0', fontWeight: 700 }}>{aiStatus.calls ?? 0}</span>
                        {' · '}
                        Last: <span style={{ color: aiStatus.lastOk ? '#3ecf8e' : (aiStatus.lastOk === false ? '#ff6b6b' : 'rgba(255,255,255,0.35)') }}>
                          {aiStatus.lastOk === null ? '—' : (aiStatus.lastOk ? 'OK' : 'Error')}
                        </span>
                        {' · '}
                        Model: <span style={{ color: '#e8e8f0' }}>{aiStatus.lastModel || aiSettings.geminiModel}</span>
                      </div>
                      <motion.button
                        onClick={runGeminiTest}
                        whileTap={{ scale: 0.98 }}
                        style={{ padding: '9px 12px', borderRadius: 10, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.06)', color: '#e8e8f0', fontWeight: 700, fontSize: 12 }}
                      >
                        Test API
                      </motion.button>
                    </div>

                    {aiStatus.lastError && (
                      <div style={{ marginTop: 8, fontSize: 12, color: '#ff6b6b' }}>
                        Last error: {aiStatus.lastError}
                      </div>
                    )}

                    <div style={{ marginTop: 10 }}>
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                        Test prompt
                      </div>
                      <input
                        value={testPrompt}
                        onChange={(e) => setTestPrompt(e.target.value)}
                        style={{
                          marginTop: 8,
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'rgba(0,0,0,0.22)',
                          border: '1px solid rgba(255,255,255,0.10)',
                          color: '#e8e8f0',
                          outline: 'none',
                          fontSize: 13,
                        }}
                      />
                    </div>

                    {testResult && (
                      <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.18)' }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: testResult.ok ? '#3ecf8e' : '#ff6b6b' }}>
                          {testResult.ok ? 'Gemini OK' : 'Gemini failed'}
                        </div>
                        <div style={{ marginTop: 6, fontSize: 12, color: 'rgba(255,255,255,0.45)', whiteSpace: 'pre-wrap' }}>
                          {testResult.ok ? JSON.stringify(testResult.data, null, 2) : testResult.error}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Privacy */}
              <section>
                <div style={sectionLabel}>Privacy</div>
                <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                  {[
                    { icon: '🔒', text: 'Zero cloud' },
                    { icon: '🗄️', text: 'Local SQLite' },
                    { icon: '🧹', text: 'Auto-cleanup 30min' },
                  ].map(f => (
                    <div key={f.text} style={{
                      flex: 1, padding: '10px 12px', background: 'rgba(255,255,255,0.04)',
                      borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', textAlign: 'center'
                    }}>
                      <div style={{ fontSize: 18, marginBottom: 4 }}>{f.icon}</div>
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{f.text}</div>
                    </div>
                  ))}
                </div>
              </section>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Status bar ── */}
      <div style={{ padding: '7px 18px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>
          <Shield size={11} /> Local-first (Gemini for demo)
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>
          <Zap size={11} /> {aiSettings?.geminiModel || 'gemini-1.5-flash'}
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.2)' }}>FlowState v0.2.0</div>
      </div>
    </div>
  );
}

const sectionLabel = { fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '0.7px' };
const winBtn = { width: 28, height: 28, borderRadius: 7, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)' };
