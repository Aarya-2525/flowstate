import { ipcMain, app } from 'electron';

/**
 * Registers IPC handlers that bridge Renderer ↔ Main ↔ Backend.
 */
export function registerIpcHandlers(mainWindow) {
  // Launcher controls
  ipcMain.handle('launcher:toggle', () => {
    if (mainWindow?.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow?.show();
      mainWindow?.focus();
    }
  });

  ipcMain.handle('launcher:hide', () => {
    mainWindow?.hide();
  });

  // Command execution — extensible command registry
  ipcMain.handle('command:execute', async (_event, commandId, args) => {
    try {
      const response = await fetch('http://localhost:8787/api/commands/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command_id: commandId, args }),
      });
      return await response.json();
    } catch (err) {
      return { error: 'Backend unavailable', offline: true };
    }
  });

  // Context fetch
  ipcMain.handle('context:get', async () => {
    try {
      const response = await fetch('http://localhost:8787/api/context/current');
      return await response.json();
    } catch {
      return { context: null, offline: true };
    }
  });

  // AI query
  ipcMain.handle('ai:query', async (_event, prompt, context) => {
    try {
      const response = await fetch('http://localhost:8787/api/ai/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, context }),
      });
      return await response.json();
    } catch {
      return { response: 'AI engine is loading...', offline: true };
    }
  });

  // Settings
  ipcMain.handle('settings:get', async () => {
    try {
      const response = await fetch('http://localhost:8787/api/settings');
      return await response.json();
    } catch {
      return { mode: 'shortcut', theme: 'dark' };
    }
  });

  ipcMain.handle('settings:update', async (_event, key, value) => {
    try {
      const response = await fetch('http://localhost:8787/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
      return await response.json();
    } catch {
      return { error: 'Backend unavailable' };
    }
  });

  // App controls
  ipcMain.handle('app:quit', () => {
    app.exit(0);
  });

  ipcMain.handle('app:getMode', async () => {
    try {
      const response = await fetch('http://localhost:8787/api/settings/mode');
      return await response.json();
    } catch {
      return { mode: 'shortcut' };
    }
  });

  ipcMain.handle('app:setMode', async (_event, mode) => {
    try {
      const response = await fetch('http://localhost:8787/api/settings/mode', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      return await response.json();
    } catch {
      return { error: 'Backend unavailable' };
    }
  });
}
