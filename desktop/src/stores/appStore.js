import { create } from 'zustand';

/**
 * FlowState App Store — Lightweight global state via Zustand.
 * Manages launcher visibility, query, commands, context, and settings.
 */
export const useAppStore = create((set, get) => ({
  // Launcher state
  isVisible: false,
  query: '',
  setQuery: (query) => set({ query }),
  clearQuery: () => set({ query: '' }),

  // Active view
  activeView: 'command-palette', // 'command-palette' | 'ai-chat' | 'settings'
  setActiveView: (view) => set({ activeView: view }),

  // Commands
  commands: [
    { id: 'ai-ask', label: 'Ask AI', icon: 'sparkles', shortcut: 'Enter', category: 'AI' },
    { id: 'context-view', label: 'View Context', icon: 'eye', shortcut: '⌘K', category: 'Context' },
    { id: 'clipboard-history', label: 'Clipboard History', icon: 'clipboard', shortcut: '⌘⇧V', category: 'Tools' },
    { id: 'quick-note', label: 'Quick Note', icon: 'pencil', shortcut: '⌘N', category: 'Tools' },
    { id: 'calculator', label: 'Calculator', icon: 'calculator', shortcut: '', category: 'Tools' },
    { id: 'settings', label: 'Settings', icon: 'settings', shortcut: '⌘,', category: 'System' },
    { id: 'toggle-mode', label: 'Toggle Mode', icon: 'toggle-left', shortcut: '⌘M', category: 'System' },
  ],

  filteredCommands: () => {
    const { query, commands } = get();
    if (!query.trim()) return commands;
    const q = query.toLowerCase();
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q)
    );
  },

  selectedIndex: 0,
  setSelectedIndex: (idx) => set({ selectedIndex: idx }),

  // Context
  currentContext: null,
  setCurrentContext: (ctx) => set({ currentContext: ctx }),

  // AI state
  aiResponse: null,
  aiLoading: false,
  setAiResponse: (response) => set({ aiResponse: response, aiLoading: false }),
  setAiLoading: (loading) => set({ aiLoading: loading }),

  // Settings
  mode: 'shortcut', // 'shortcut' | 'always-on'
  theme: 'dark',
  setMode: (mode) => set({ mode }),
  setTheme: (theme) => set({ theme }),

  // Reset
  reset: () => set({
    query: '',
    selectedIndex: 0,
    activeView: 'command-palette',
    aiResponse: null,
    aiLoading: false,
  }),
}));
