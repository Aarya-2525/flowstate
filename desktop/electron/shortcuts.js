import { globalShortcut } from 'electron';

/**
 * Registers global keyboard shortcuts for FlowState.
 * Default: Alt+Space to toggle the launcher.
 */
export function registerShortcuts(toggleLauncher) {
  const shortcutMap = {
    'Alt+Space': toggleLauncher,
  };

  for (const [accelerator, handler] of Object.entries(shortcutMap)) {
    const success = globalShortcut.register(accelerator, handler);
    if (!success) {
      console.warn(`[FlowState] Failed to register shortcut: ${accelerator}`);
    }
  }
}
