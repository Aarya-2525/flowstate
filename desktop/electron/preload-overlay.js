import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('flowstateOverlay', {
  onSuggestion: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('overlay:suggestion', handler);
    return () => ipcRenderer.removeListener('overlay:suggestion', handler);
  },
  accept: (payload) => ipcRenderer.invoke('overlay:accept', payload),
  dismiss: () => ipcRenderer.invoke('overlay:dismiss'),
});
