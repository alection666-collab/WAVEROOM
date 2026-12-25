const { spawn } = require('node:child_process');
const path = require('node:path');
const desktopDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(desktopDir, '..');
const electronCli = path.join(desktopDir, 'node_modules', 'electron', 'cli.js');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const vite = spawn(npmCommand, ['run', 'dev', '--', '--config', 'vite.config.desktop.ts', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
  { cwd: rootDir, stdio: 'inherit', shell: process.platform === 'win32' });
let electron = null;
let stopping = false;
async function waitForVite() {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try { const response = await fetch('http://127.0.0.1:4173'); if (response.ok) return; }
    catch { /* Vite is still starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Vite не запустился на 127.0.0.1:4173 за 30 секунд.');
}
function stop() {
  if (stopping) return;
  stopping = true;
  if (electron && !electron.killed) electron.kill();
  if (vite && !vite.killed) vite.kill();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
(async () => {
  try {
    await waitForVite();
    electron = spawn(process.execPath, [electronCli, desktopDir], {
      cwd: desktopDir, stdio: 'inherit',
      env: { ...process.env, WAVECORE_DEV_SERVER_URL: 'http://127.0.0.1:4173/desktop.html' }
    });
    electron.on('exit', code => { stop(); process.exitCode = code || 0; });
  } catch (error) { console.error(error.message); stop(); process.exitCode = 1; }
})();
