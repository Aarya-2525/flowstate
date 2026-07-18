import { createServer } from 'vite';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

// Starts Vite on a free port, then launches Electron pointing at it.
async function main() {
  const server = await createServer({
    configFile: undefined, // use default resolution (vite.config.js)
  });

  await server.listen(0);
  const urls = server.resolvedUrls;
  const devUrl = (urls?.local && urls.local[0]) ? urls.local[0] : 'http://localhost:5173/';

  console.log(`[FlowState] Vite dev server: ${devUrl}`);

  const electronCmd =
    process.platform === 'win32'
      ? fileURLToPath(new URL('../node_modules/.bin/electron.cmd', import.meta.url))
      : fileURLToPath(new URL('../node_modules/.bin/electron', import.meta.url));
  const child = spawn(
    electronCmd,
    ['.'],
    {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: (() => {
        const env = { ...process.env, FLOWSTATE_DEV_URL: devUrl };
        // If inherited (e.g. launched from an Electron-based tool), this makes
        // the electron binary run as plain Node and the app fails to boot.
        delete env.ELECTRON_RUN_AS_NODE;
        return env;
      })(),
    }
  );

  child.on('exit', async (code) => {
    try { await server.close(); } catch {}
    process.exit(code ?? 0);
  });
}

main().catch((e) => {
  console.error('[FlowState] dev startup failed', e);
  process.exit(1);
});

