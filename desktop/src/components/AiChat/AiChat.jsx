import { useRef, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Send, Sparkles, Loader2 } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';

export default function AiChat() {
  const inputRef = useRef(null);
  const [input, setInput] = useState('');
  const { setActiveView, aiResponse, aiLoading, setAiLoading, setAiResponse, currentContext } = useAppStore();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!input.trim() || aiLoading) return;

    setAiLoading(true);
    try {
      const result = await window.flowstate?.queryAI?.(input, currentContext);
      setAiResponse(result?.response || result?.error || 'No response received.');
    } catch {
      setAiResponse('AI engine is currently unavailable.');
    }
    setInput('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setActiveView('command-palette');
      setAiResponse(null);
    }
  };

  return (
    <div className="flex flex-col" onKeyDown={handleKeyDown}>
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-[var(--color-fs-border)]">
        <button
          onClick={() => { setActiveView('command-palette'); setAiResponse(null); }}
          className="p-1 rounded-md hover:bg-[var(--color-fs-surface-hover)] text-[var(--color-fs-text-muted)]
                     hover:text-[var(--color-fs-text)] transition-colors"
        >
          <ArrowLeft size={16} />
        </button>
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-[var(--color-fs-accent)]" />
          <span className="text-sm font-medium text-[var(--color-fs-text)]">Ask FlowState AI</span>
        </div>
        <span className="ml-auto text-[11px] text-[var(--color-fs-text-muted)]">Local • Private</span>
      </div>

      {/* Response Area */}
      <div className="min-h-[120px] max-h-[260px] overflow-y-auto px-5 py-4">
        {aiLoading ? (
          <div className="flex items-center gap-3 text-[var(--color-fs-text-secondary)]">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
            >
              <Loader2 size={18} />
            </motion.div>
            <span className="text-sm">Thinking locally...</span>
          </div>
        ) : aiResponse ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="text-sm text-[var(--color-fs-text)] leading-relaxed whitespace-pre-wrap"
          >
            {aiResponse}
          </motion.div>
        ) : (
          <div className="flex flex-col items-center justify-center py-6 gap-2 text-center">
            <div className="w-10 h-10 rounded-full bg-[var(--color-fs-accent-soft)] flex items-center justify-center mb-1">
              <Sparkles size={20} className="text-[var(--color-fs-accent)]" />
            </div>
            <p className="text-sm text-[var(--color-fs-text-secondary)]">
              Ask anything — processed locally on your device
            </p>
            <p className="text-xs text-[var(--color-fs-text-muted)]">
              Your data never leaves this machine
            </p>
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex items-center gap-3 px-5 py-3 border-t border-[var(--color-fs-border)]">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask something..."
          className="flex-1 bg-transparent text-[var(--color-fs-text)] text-sm
                     placeholder:text-[var(--color-fs-text-muted)] outline-none"
          disabled={aiLoading}
        />
        <button
          type="submit"
          disabled={!input.trim() || aiLoading}
          className="p-2 rounded-lg bg-[var(--color-fs-accent)] text-white
                     disabled:opacity-30 hover:brightness-110 transition-all"
        >
          <Send size={14} />
        </button>
      </form>
    </div>
  );
}
