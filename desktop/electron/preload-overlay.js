import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('flowstateOverlay', {
  onSuggestion: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('overlay:suggestion', handler);
    return () => ipcRenderer.removeListener('overlay:suggestion', handler);
  },
  onLoading: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('overlay:loading', handler);
    return () => ipcRenderer.removeListener('overlay:loading', handler);
  },
  accept: (payload) => ipcRenderer.invoke('overlay:accept', payload),
  dismiss: () => ipcRenderer.invoke('overlay:dismiss'),
  resize: (height) => ipcRenderer.invoke('overlay:resize', height),
});
