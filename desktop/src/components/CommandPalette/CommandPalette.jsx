import { useRef, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Search, Sparkles, Eye, Clipboard, PencilLine, Calculator, Settings, ToggleLeft } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';

const ICON_MAP = {
  sparkles: Sparkles,
  eye: Eye,
  clipboard: Clipboard,
  pencil: PencilLine,
  calculator: Calculator,
  settings: Settings,
  'toggle-left': ToggleLeft,
};

export default function CommandPalette() {
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const {
    query, setQuery, clearQuery,
    filteredCommands, selectedIndex, setSelectedIndex,
    setActiveView,
  } = useAppStore();

  const commands = filteredCommands();

  // Auto-focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Scroll selected item into view
  useEffect(() => {
    const el = listRef.current?.children[selectedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const handleExecute = useCallback((cmd) => {
    if (cmd.id === 'ai-ask') {
      setActiveView('ai-chat');
    } else if (cmd.id === 'settings') {
      setActiveView('settings');
    } else {
      window.flowstate?.executeCommand?.(cmd.id, { query });
      window.flowstate?.hideLauncher?.();
    }
    clearQuery();
  }, [query, setActiveView, clearQuery]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(Math.min(selectedIndex + 1, commands.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(Math.max(selectedIndex - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (query.trim() && commands.length === 0) {
        // Direct AI query if no commands match
        setActiveView('ai-chat');
      } else if (commands[selectedIndex]) {
        handleExecute(commands[selectedIndex]);
      }
    }
  }, [selectedIndex, commands, query, setSelectedIndex, handleExecute, setActiveView]);

  return (
    <div className="flex flex-col">
      {/* Search Input */}
      <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--color-fs-border)]">
        <Search size={18} className="text-[var(--color-fs-text-muted)] flex-shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Type a command or ask anything..."
          className="flex-1 bg-transparent text-[var(--color-fs-text)] text-[15px] font-light
                     placeholder:text-[var(--color-fs-text-muted)] outline-none"
          spellCheck={false}
          autoComplete="off"
        />
        {query && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={() => { clearQuery(); inputRef.current?.focus(); }}
            className="text-[var(--color-fs-text-muted)] hover:text-[var(--color-fs-text-secondary)] transition-colors"
          >
            <kbd>Esc</kbd>
          </motion.button>
        )}
      </div>

      {/* Command List */}
      <div ref={listRef} className="overflow-y-auto" style={{ maxHeight: '340px' }}>
        {commands.length > 0 ? (
          <div className="py-2 px-2">
            {groupByCategory(commands).map(([category, cmds]) => (
              <div key={category} className="mb-1">
                <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-fs-text-muted)]">
                  {category}
                </div>
                {cmds.map((cmd) => {
                  const idx = commands.indexOf(cmd);
                  const isSelected = idx === selectedIndex;
                  const Icon = ICON_MAP[cmd.icon] || Sparkles;

                  return (
                    <motion.button
                      key={cmd.id}
                      onClick={() => handleExecute(cmd)}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-fs-sm)]
                                  text-left transition-all duration-[var(--duration-fs-fast)] cursor-default
                                  ${isSelected
                                    ? 'bg-[var(--color-fs-accent-soft)] text-[var(--color-fs-text)]'
                                    : 'text-[var(--color-fs-text-secondary)] hover:bg-[var(--color-fs-surface-hover)]'
                                  }`}
                      layout
                    >
                      <div className={`flex-shrink-0 w-8 h-8 rounded-[var(--radius-fs-sm)] flex items-center justify-center
                                       ${isSelected
                                         ? 'bg-[var(--color-fs-accent)] text-white'
                                         : 'bg-[rgba(255,255,255,0.04)] text-[var(--color-fs-text-muted)]'
                                       } transition-colors duration-[var(--duration-fs-fast)]`}
                      >
                        <Icon size={16} strokeWidth={1.8} />
                      </div>
                      <span className="flex-1 text-[14px] font-medium">{cmd.label}</span>
                      {cmd.shortcut && (
                        <div className="flex gap-1">
                          {cmd.shortcut.split('').map((k, i) =>
                            k === '⌘' || k === '⇧' ?
                              <kbd key={i}>{k}</kbd> :
                              <kbd key={i}>{k}</kbd>
                          )}
                        </div>
                      )}
                      {isSelected && (
                        <motion.div
                          className="w-1.5 h-1.5 rounded-full bg-[var(--color-fs-accent)]"
                          layoutId="selected-dot"
                          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                        />
                      )}
                    </motion.button>
                  );
                })}
              </div>
            ))}
          </div>
        ) : query.trim() ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Sparkles size={28} className="text-[var(--color-fs-accent)]" strokeWidth={1.5} />
            <p className="text-[var(--color-fs-text-secondary)] text-sm">
              Press <kbd>Enter</kbd> to ask AI
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Groups commands by category preserving order */
function groupByCategory(commands) {
  const map = new Map();
  for (const cmd of commands) {
    if (!map.has(cmd.category)) map.set(cmd.category, []);
    map.get(cmd.category).push(cmd);
  }
  return [...map.entries()];
}
