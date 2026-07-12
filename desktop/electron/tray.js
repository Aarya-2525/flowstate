import { Tray, Menu, nativeImage } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Creates the system tray icon and context menu.
 */
export function createTray(toggleLauncher) {
  // Create a simple 16x16 tray icon programmatically
  const icon = nativeImage.createFromBuffer(
    Buffer.alloc(16 * 16 * 4, 0),
    { width: 16, height: 16 }
  );

  const tray = new Tray(icon);
  tray.setToolTip('FlowState — Alt+Space to launch');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open FlowState',
      click: toggleLauncher,
    },
    { type: 'separator' },
    {
      label: 'Settings',
      click: () => {
        // TODO: Open settings window
      },
    },
    { type: 'separator' },
    {
      label: 'Quit FlowState',
      click: () => {
        const { app } = require('electron');
        app.exit(0);
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', toggleLauncher);

  return tray;
}
