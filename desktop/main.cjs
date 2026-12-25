const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.flac']);
const CUE_ID_PATTERN = /^[a-zA-Z0-9._-]{1,96}$/;

class WaveCoreProcess {
  constructor() {
    this.child = null;
    this.ready = false;
    this.backend = 'unknown';
    this.deviceName = '';
    this.sampleRate = 0;
    this.channels = 0;
    this.error = '';
    this.buffer = '';
    this.pending = null;
    this.queue = Promise.resolve();
    this.readyPromise = null;
    this.resolveReady = null;
    this.rejectReady = null;
  }

  getBinaryPath() {
    if (app.isPackaged) return path.join(process.resourcesPath, 'wavecore', 'wavecore-host.exe');
    return process.env.WAVECORE_HOST_PATH ||
      path.resolve(__dirname, '../build/wavecore/Release/wavecore-host.exe');
  }

  start() {
    if (this.child) return this.readyPromise;
    const binary = this.getBinaryPath();

    this.readyPromise = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });

    if (process.platform !== 'win32') {
      this.error = 'Нативный WAVECORE пока собран только для Windows x64.';
      this.rejectReady(new Error(this.error));
      return this.readyPromise;
    }
    if (!fs.existsSync(binary)) {
      this.error = 'Не найден wavecore-host.exe. Сначала собери native/wavecore.';
      this.rejectReady(new Error(this.error));
      return this.readyPromise;
    }

    this.child = spawn(binary, [], {
      cwd: path.dirname(binary),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.onStdout(chunk));
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', chunk => {
      const value = String(chunk).trim();
      if (value) console.error('[WAVECORE]', value);
    });
    this.child.on('error', error => {
      this.error = error.message;
      if (this.rejectReady) this.rejectReady(error);
      this.rejectPending(error);
    });
    this.child.on('exit', (code, signal) => {
      this.ready = false;
      this.deviceName = '';
      this.sampleRate = 0;
      this.channels = 0;
      const error = new Error('WAVECORE завершился: code=' + code + ', signal=' + signal);
      this.error = error.message;
      this.rejectPending(error);
      this.child = null;
      if (this.rejectReady) this.rejectReady(error);
    });

    const timeout = setTimeout(() => {
      if (!this.ready && this.rejectReady) {
        const error = new Error('WAVECORE не ответил при запуске за 12 секунд.');
        this.error = error.message;
        this.rejectReady(error);
      }
    }, 12000);
    this.readyPromise.finally(() => clearTimeout(timeout)).catch(() => undefined);
    return this.readyPromise;
  }

  onStdout(chunk) {
    this.buffer += chunk;
    let newline = this.buffer.indexOf('\n');
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line) this.onMessage(line);
      newline = this.buffer.indexOf('\n');
    }
  }

  onMessage(line) {
    let message;
    try { message = JSON.parse(line); }
    catch { console.error('[WAVECORE] Неверный JSON:', line); return; }

    if (message.event === 'ready') {
      this.ready = true;
      this.backend = message.backend || 'unknown';
      this.deviceName = typeof message.device === 'string' ? message.device : '';
      this.sampleRate = Number(message.sampleRate) || 0;
      this.channels = Number(message.channels) || 0;
      this.error = '';
      if (this.resolveReady) this.resolveReady(message);
      this.resolveReady = null;
      this.rejectReady = null;
      return;
    }
    if (this.pending) {
      const pending = this.pending;
      this.pending = null;
      clearTimeout(pending.timeout);
      if (message.ok) pending.resolve(message);
      else pending.reject(new Error(message.error || 'Ошибка WAVECORE.'));
    }
  }

  rejectPending(error) {
    if (!this.pending) return;
    const pending = this.pending;
    this.pending = null;
    clearTimeout(pending.timeout);
    pending.reject(error);
  }

  sendNow(line) {
    return new Promise((resolve, reject) => {
      if (!this.ready || !this.child || !this.child.stdin.writable) {
        reject(new Error(this.error || 'WAVECORE не готов.'));
        return;
      }
      const timeout = setTimeout(() => {
        if (!this.pending) return;
        const pending = this.pending;
        this.pending = null;
        pending.reject(new Error('Тайм-аут ответа WAVECORE.'));
      }, 12000);
      this.pending = { resolve, reject, timeout };
      this.child.stdin.write(line + '\n', 'utf8', error => {
        if (!error) return;
        if (this.pending) {
          const pending = this.pending;
          this.pending = null;
          clearTimeout(pending.timeout);
          pending.reject(error);
        }
      });
    });
  }

  async send(line) {
    if (!this.ready) await this.start();
    const task = this.queue.then(() => this.sendNow(line));
    this.queue = task.catch(() => undefined);
    return task;
  }

  status() {
    return {
      ready: this.ready,
      backend: this.ready ? this.backend : 'unknown',
      playbackDeviceName: this.ready ? this.deviceName : undefined,
      sampleRate: this.ready ? this.sampleRate : undefined,
      channels: this.ready ? this.channels : undefined,
      error: this.ready ? undefined : this.error || 'WAVECORE ещё не запущен.'
    };
  }

  async shutdown() {
    if (!this.child) return;
    try {
      if (this.ready) await Promise.race([
        this.send('QUIT'),
        new Promise(resolve => setTimeout(resolve, 1200))
      ]);
    } catch { /* The process may already be closing. */ }
    if (this.child) this.child.kill();
    this.child = null;
    this.ready = false;
  }
}

const wavecore = new WaveCoreProcess();

function assertCueId(id) {
  if (typeof id !== 'string' || !CUE_ID_PATTERN.test(id)) throw new Error('Недопустимый идентификатор Cue.');
}
function quoteCommandValue(value) {
  return '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}
function clampNumber(value, min, max, label) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) throw new Error(label + ': требуется число.');
  return Math.min(max, Math.max(min, numeric));
}
async function validateAudioPath(filePath) {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('Нужен абсолютный путь к аудиофайлу.');
  if (!AUDIO_EXTENSIONS.has(path.extname(filePath).toLowerCase())) throw new Error('Поддерживаются только WAV, MP3 и FLAC.');
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) throw new Error('Выбранный путь не является файлом.');
  return filePath;
}

ipcMain.handle('wavecore:getStatus', async () => wavecore.status());

const LOCAL_LIBRARY_SETTINGS_FILE = path.join(app.getPath('userData'), 'local-library.json');
const MAX_LOCAL_LIBRARY_FILES = 20000;

function readLocalLibrarySettings() {
  try {
    const value = JSON.parse(fs.readFileSync(LOCAL_LIBRARY_SETTINGS_FILE, 'utf8'));
    return value && typeof value.folderPath === 'string' ? value : { folderPath: '' };
  } catch { return { folderPath: '' }; }
}

async function saveLocalLibraryFolder(folderPath) {
  await fs.promises.mkdir(path.dirname(LOCAL_LIBRARY_SETTINGS_FILE), { recursive: true });
  const temporary = LOCAL_LIBRARY_SETTINGS_FILE + '.tmp';
  await fs.promises.writeFile(temporary, JSON.stringify({ folderPath, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
  await fs.promises.rename(temporary, LOCAL_LIBRARY_SETTINGS_FILE);
}

async function scanAudioDirectory(folderPath) {
  if (typeof folderPath !== 'string' || !path.isAbsolute(folderPath)) {
    throw new Error('Путь к папке должен быть абсолютным.');
  }
  const root = path.resolve(folderPath);
  const rootStat = await fs.promises.stat(root);
  if (!rootStat.isDirectory()) throw new Error('Сохранённый путь больше не является папкой.');

  const files = [];
  const pending = [root];
  let truncated = false;
  while (pending.length) {
    const current = pending.pop();
    let entries;
    try { entries = await fs.promises.readdir(current, { withFileTypes: true }); }
    catch (error) {
      if (current === root) throw error;
      console.warn('Не удалось просканировать папку WAVEROOM:', current, error);
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    for (const entry of entries) {
      if (files.length >= MAX_LOCAL_LIBRARY_FILES) {
        truncated = true;
        break;
      }
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        pending.push(fullPath);
      } else if (entry.isFile() && AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        try {
          const stat = await fs.promises.stat(fullPath);
          if (stat.isFile()) files.push({ filePath: fullPath, name: entry.name, size: stat.size });
        } catch (error) {
          console.warn('Не удалось прочитать аудиофайл WAVEROOM:', fullPath, error);
        }
      }
    }
    if (truncated) break;
  }
  files.sort((a, b) => a.filePath.localeCompare(b.filePath, 'ru'));
  return { files, truncated };
}

ipcMain.handle('wavecore:getLocalLibraryFolder', async () => {
  return readLocalLibrarySettings().folderPath || '';
});

ipcMain.handle('wavecore:pickLocalLibraryFolder', async event => {
  const parent = BrowserWindow.fromWebContents(event.sender);
  const savedFolder = readLocalLibrarySettings().folderPath;
  const defaultPath = savedFolder && fs.existsSync(savedFolder) ? savedFolder : app.getPath('music');
  const result = await dialog.showOpenDialog(parent || undefined, {
    title: 'Выбрать папку с музыкой для WAVEROOM',
    defaultPath,
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const folderPath = path.resolve(result.filePaths[0]);
  const stat = await fs.promises.stat(folderPath);
  if (!stat.isDirectory()) throw new Error('Выбранный путь не является папкой.');
  await saveLocalLibraryFolder(folderPath);
  const scan = await scanAudioDirectory(folderPath);
  return { folderPath, files: scan.files, truncated: scan.truncated };
});

ipcMain.handle('wavecore:scanLocalLibraryFolder', async (_event, requestedPath) => {
  const savedFolder = readLocalLibrarySettings().folderPath;
  if (!savedFolder || path.resolve(String(requestedPath || '')) !== path.resolve(savedFolder)) {
    throw new Error('Путь не совпадает с сохранённой папкой Local Library.');
  }
  const scan = await scanAudioDirectory(savedFolder);
  return { folderPath: savedFolder, files: scan.files, truncated: scan.truncated };
});

ipcMain.handle('wavecore:pickAudioFiles', async event => {
  const parent = BrowserWindow.fromWebContents(event.sender);
  const savedFolder = readLocalLibrarySettings().folderPath;
  const defaultPath = savedFolder && fs.existsSync(savedFolder) ? savedFolder : app.getPath('music');
  const result = await dialog.showOpenDialog(parent || undefined, {
    title: 'Добавить аудиофайлы в WAVEROOM',
    defaultPath,
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'flac'] }]
  });
  if (result.canceled) return [];
  const files = [];
  for (const filePath of result.filePaths) {
    try {
      const stat = await fs.promises.stat(filePath);
      if (stat.isFile()) files.push({ filePath, name: path.basename(filePath), size: stat.size });
    } catch (error) { console.warn('Не удалось прочитать файл', filePath, error); }
  }
  return files;
});

ipcMain.handle('wavecore:loadCue', async (_event, id, filePath, streamFromDisk) => {
  assertCueId(id);
  const validPath = await validateAudioPath(filePath);
  await wavecore.send((streamFromDisk ? 'LOAD_STREAM ' : 'LOAD ') + id + ' ' + quoteCommandValue(validPath));
  return true;
});
ipcMain.handle('wavecore:unloadCue', async (_event, id) => {
  assertCueId(id); await wavecore.send('UNLOAD ' + id); return true;
});
ipcMain.handle('wavecore:playCue', async (_event, id) => {
  assertCueId(id); await wavecore.send('PLAY ' + id); return true;
});
ipcMain.handle('wavecore:pauseCue', async (_event, id) => {
  assertCueId(id); await wavecore.send('PAUSE ' + id); return true;
});
ipcMain.handle('wavecore:stopCue', async (_event, id) => {
  assertCueId(id); await wavecore.send('STOP ' + id); return true;
});
ipcMain.handle('wavecore:seekCue', async (_event, id, seconds) => {
  assertCueId(id);
  const position = clampNumber(seconds, 0, 86400, 'Позиция');
  await wavecore.send('SEEK ' + id + ' ' + position); return true;
});
ipcMain.handle('wavecore:setCueGain', async (_event, id, gain) => {
  assertCueId(id);
  const value = clampNumber(gain, 0, 2, 'Уровень Cue');
  await wavecore.send('GAIN ' + id + ' ' + value); return true;
});
ipcMain.handle('wavecore:fadeCue', async (_event, id, from, to, durationMs, startIfStopped) => {
  assertCueId(id);
  const start = clampNumber(from, 0, 2, 'Начальный уровень');
  const end = clampNumber(to, 0, 2, 'Конечный уровень');
  const duration = Math.round(clampNumber(durationMs, 0, 600000, 'Длительность Fade'));
  await wavecore.send('FADE ' + id + ' ' + start + ' ' + end + ' ' + duration + ' ' + (startIfStopped === false ? '0' : '1'));
  return true;
});
ipcMain.handle('wavecore:setCueLooping', async (_event, id, looping) => {
  assertCueId(id); await wavecore.send('LOOP ' + id + ' ' + (looping ? '1' : '0')); return true;
});
ipcMain.handle('wavecore:setMasterGain', async (_event, gain) => {
  const value = clampNumber(gain, 0, 2, 'Master');
  await wavecore.send('MASTER ' + value); return true;
});
ipcMain.handle('wavecore:getCueStatus', async (_event, id) => {
  assertCueId(id);
  const result = await wavecore.send('STATUS ' + id);
  return {
    id,
    playing: !!result.playing,
    gain: Number(result.gain) || 0,
    positionSeconds: Number(result.positionSeconds) || 0,
    durationSeconds: Number(result.durationSeconds) || 0
  };
});
ipcMain.handle('wavecore:stopAll', async () => {
  await wavecore.send('STOPALL');
  return true;
});

function createWindow() {
  const window = new BrowserWindow({
    width: 1440, height: 920, minWidth: 980, minHeight: 680,
    backgroundColor: '#090b10', title: 'WAVEROOM', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    const allowed = app.isPackaged
      ? url.startsWith('file://')
      : url.startsWith('http://127.0.0.1:4173/');
    if (!allowed) event.preventDefault();
  });
  if (app.isPackaged) {
    window.loadFile(path.join(process.resourcesPath, 'waveroom-ui', 'desktop.html'));
  } else {
    window.loadURL(process.env.WAVECORE_DEV_SERVER_URL || 'http://127.0.0.1:4173/desktop.html');
  }
  return window;
}

let isQuitting = false;
app.on('before-quit', event => {
  if (isQuitting) return;
  event.preventDefault();
  isQuitting = true;
  wavecore.shutdown().finally(() => app.quit());
});
app.whenReady().then(() => {
  wavecore.start().catch(error => console.error('[WAVECORE] Не удалось запустить нативный движок:', error.message));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
