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
  platform: process.platform,
});
