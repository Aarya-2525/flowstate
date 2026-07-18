import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('flowstate', {
  // App controls
  minimize: () => ipcRenderer.invoke('app:minimize'),
  close: () => ipcRenderer.invoke('app:close'),
  quit: () => ipcRenderer.invoke('app:quit'),
  // Mode
  getMode: () => ipcRenderer.invoke('app:getMode'),
  setMode: (mode) => ipcRenderer.invoke('app:setMode', mode),
  // Shortcut
  getShortcut: () => ipcRenderer.invoke('app:getShortcut'),
  setShortcut: (s) => ipcRenderer.invoke('app:setShortcut', s),
  onShortcutChanged: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on('shortcut:changed', handler);
    return () => ipcRenderer.removeListener('shortcut:changed', handler);
  },
  // Demo triggers
  triggerSuggestion: (s) => ipcRenderer.invoke('demo:triggerSuggestion', s),
  hideOverlay: () => ipcRenderer.invoke('demo:hideOverlay'),
  onDemoAccepted: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on('demo:accepted', handler);
    return () => ipcRenderer.removeListener('demo:accepted', handler);
  },
  // Gemini settings (stored locally in main process)
  getAiSettings: () => ipcRenderer.invoke('ai:getSettings'),
  setGeminiApiKey: (key) => ipcRenderer.invoke('ai:setGeminiApiKey', key),
  clearGeminiApiKey: () => ipcRenderer.invoke('ai:clearGeminiApiKey'),
  setGeminiModel: (model) => ipcRenderer.invoke('ai:setGeminiModel', model),
  getAiStatus: () => ipcRenderer.invoke('ai:getStatus'),
  testGemini: (text) => ipcRenderer.invoke('ai:test', text),
  // Permissions
  getPermissions: () => ipcRenderer.invoke('perm:get'),
  setAllowedFolders: (folders) => ipcRenderer.invoke('perm:setAllowedFolders', folders),
  setCalendarEnabled: (enabled) => ipcRenderer.invoke('perm:setCalendarEnabled', enabled),
  pickFolders: () => ipcRenderer.invoke('perm:pickFolders'),
  // Backend: health, semantic search, indexing, local AI, clipboard history
  backendHealth: () => ipcRenderer.invoke('backend:health'),
  search: (query, limit) => ipcRenderer.invoke('backend:search', query, limit),
  indexStart: () => ipcRenderer.invoke('backend:indexStart'),
  indexStatus: () => ipcRenderer.invoke('backend:indexStatus'),
  queryAI: (prompt, context) => ipcRenderer.invoke('ai:query', prompt, context),
  clipHistory: (limit) => ipcRenderer.invoke('clip:history', limit),
  clipSearch: (query, limit) => ipcRenderer.invoke('clip:search', query, limit),
  // Knowledge graph
  graphStats: () => ipcRenderer.invoke('graph:stats'),
  graphEntities: (type, limit) => ipcRenderer.invoke('graph:entities', type, limit),
  graphEntity: (name) => ipcRenderer.invoke('graph:entity', name),
  graphTasks: (limit) => ipcRenderer.invoke('graph:tasks', limit),
  platform: process.platform,
});
