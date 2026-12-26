const { app, BrowserWindow, Notification, ipcMain, session, shell } = require('electron');
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const dgram = require('dgram');
const net = require('net');
const os = require('os');

app.setAppUserModelId('com.cistek.erp');

let mainWindow = null;
let serverProc = null;
let serverLogStream = null;
let isQuitting = false;
let activeServerUrl = 'http://127.0.0.1:3000';
let serverExitInfo = null;
let recentStderr = '';
let kioskLocked = false;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getRootDir() {
  return app.isPackaged ? process.resourcesPath : path.join(__dirname, '..');
}

function getDataDir() {
  const dir = path.join(app.getPath('userData'), 'cistek-data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getLogPath() {
  const userData = app.getPath('userData');
  fs.mkdirSync(userData, { recursive: true });
  return path.join(userData, 'cistek-server.log');
}

function getAppIconPath() {
  const rootDir = getRootDir();
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(rootDir, 'public', 'icon.ico'),
          path.join(rootDir, 'public', 'pwa-512x512.png'),
          path.join(rootDir, 'public', 'cistek-logo.png'),
        ]
      : [
          path.join(rootDir, 'public', 'pwa-512x512.png'),
          path.join(rootDir, 'public', 'cistek-logo.png'),
        ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function httpGetJson(url, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        if (body.length < 65536) body += chunk;
      });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode || 0, json: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode || 0, json: null });
        }
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
  });
}

async function isCistekServerRunning(port) {
  try {
    const res = await httpGetJson(`http://127.0.0.1:${port}/api/server-info`, 1000);
    return res.status === 200 && Boolean(res.json && res.json.ok === true);
  } catch {
    return false;
  }
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net
      .createServer()
      .once('error', () => resolve(false))
      .once('listening', () => {
        tester.close(() => resolve(true));
      })
      .listen(port, '0.0.0.0');
  });
}

async function resolveTargetPort() {
  const preferred = Number(process.env.CISTEK_PORT || process.env.PORT || 3000);
  if (await isCistekServerRunning(preferred)) {
    return { port: preferred, reuseExisting: true };
  }
  for (let p = preferred; p <= preferred + 20; p++) {
    if (await isPortFree(p)) {
      return { port: p, reuseExisting: false };
    }
  }
  throw new Error(`No hay puertos disponibles entre ${preferred} y ${preferred + 20}.`);
}

function appendLog(line) {
  try {
    if (serverLogStream && !serverLogStream.destroyed) {
      serverLogStream.write(`[${new Date().toISOString()}] ${line}`);
    }
  } catch {
    // Ignore log write failure
  }
}

function stopEmbeddedServer() {
  if (serverProc && !serverProc.killed) {
    try {
      serverProc.kill();
    } catch {
      // Ignore kill failure
    }
  }
  serverProc = null;
  if (serverLogStream) {
    try {
      serverLogStream.end();
    } catch {
      // Ignore
    }
    serverLogStream = null;
  }
}

function startEmbeddedServer(port) {
  const rootDir = getRootDir();
  const bundledServer = path.join(rootDir, 'dist-server', 'server.cjs');
  if (!fs.existsSync(bundledServer)) {
    throw new Error(`No se encontró el servidor empaquetado en:\n${bundledServer}`);
  }

  const dataDir = getDataDir();
  const logPath = getLogPath();
  serverExitInfo = null;
  recentStderr = '';

  try {
    if (fs.existsSync(logPath) && fs.statSync(logPath).size > 2 * 1024 * 1024) {
      fs.truncateSync(logPath, 0);
    }
    serverLogStream = fs.createWriteStream(logPath, { flags: 'a' });
  } catch {
    serverLogStream = null;
  }

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    CISTEK_APP_ROOT: rootDir,
    CISTEK_DATA_DIR: dataDir,
    CISTEK_DUAL_STACK: '1',
    ELECTRON_RUN_AS_NODE: '1',
  };

  appendLog(`Iniciando servidor embebido en puerto ${port} (dataDir=${dataDir})\n`);

  serverProc = spawn(process.execPath, [bundledServer], {
    cwd: rootDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  if (serverProc.stdout) {
    serverProc.stdout.on('data', (chunk) => {
      appendLog(`[OUT] ${chunk.toString('utf8')}`);
    });
  }

  if (serverProc.stderr) {
    serverProc.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      recentStderr = (recentStderr + text).slice(-4000);
      appendLog(`[ERR] ${text}`);
    });
  }

  serverProc.on('error', (err) => {
    recentStderr = (recentStderr + `\n${err.message}`).slice(-4000);
    appendLog(`[SPAWN ERROR] ${err.stack || err.message}\n`);
    serverExitInfo = { code: -1, signal: null, error: err.message };
  });

  serverProc.on('exit', (code, signal) => {
    appendLog(`Servidor finalizado (code=${code}, signal=${signal})\n`);
    serverExitInfo = { code, signal };
    serverProc = null;
  });
}

function waitForServer(port, maxWaitMs = 20000) {
  const deadline = Date.now() + maxWaitMs;
  const checkUrl = `http://127.0.0.1:${port}/api/auth/status`;

  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (serverExitInfo && !isQuitting) {
        reject(
          new Error(
            `El servidor interno se cerró inesperadamente (código ${serverExitInfo.code ?? 'desconocido'}).`
          )
        );
        return;
      }

      const req = http.get(checkUrl, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else if (Date.now() >= deadline) {
          reject(new Error(`El servidor respondió con estado ${res.statusCode}.`));
        } else {
          setTimeout(attempt, 300);
        }
      });

      req.setTimeout(1500, () => req.destroy());
      req.on('error', () => {
        if (Date.now() >= deadline) {
          reject(new Error('El servidor interno no respondió a tiempo.'));
        } else {
          setTimeout(attempt, 300);
        }
      });
    };
    attempt();
  });
}

async function resolveBrowserUrl(port) {
  try {
    const res = await httpGetJson(`http://localhost:${port}/api/auth/status`, 1200);
    if (res.status >= 200 && res.status < 500) {
      return `http://localhost:${port}`;
    }
  } catch {
    // Fallback to IPv4 loopback
  }
  return `http://127.0.0.1:${port}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildErrorHtml(title, detail) {
  const logPath = getLogPath();
  const stderrBlock = recentStderr.trim()
    ? `<pre>${escapeHtml(recentStderr.trim())}</pre>`
    : '';
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; box-sizing: border-box; }
  .card { max-width: 560px; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 28px; box-shadow: 0 20px 50px rgba(0,0,0,.45); }
  h1 { margin: 0 0 10px; font-size: 20px; color: #f87171; }
  p { margin: 0 0 14px; font-size: 14px; line-height: 1.5; color: #cbd5e1; white-space: pre-wrap; }
  .meta { font-size: 12px; color: #94a3b8; word-break: break-all; margin-bottom: 16px; }
  pre { background: #020617; color: #fca5a5; padding: 12px; border-radius: 10px; font-size: 11px; max-height: 180px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
  button { background: #2563eb; color: #fff; border: 0; border-radius: 10px; padding: 10px 18px; font-size: 14px; font-weight: 600; cursor: pointer; }
  button:hover { background: #1d4ed8; }
</style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(detail)}</p>
    <div class="meta">Archivo de registro: ${escapeHtml(logPath)}</div>
    ${stderrBlock}
    <button onclick="window.cistekDesktop && window.cistekDesktop.retryBoot()">Reintentar</button>
  </div>
</body>
</html>`;
}

function getCleanChromeUserAgent() {
  const raw = app.userAgentFallback || '';
  return raw.replace(/\sElectron\/[^\s]+/g, '').replace(/\s+cistek[^\s]*/gi, '');
}

const activeDesktopNotifs = new Set();

function showDesktopNotification(opts) {
  try {
    if (Notification.isSupported()) {
      const urgent = Boolean(opts?.urgent);
      const rawDur = Number(opts?.durationSec);
      const durationSec = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(60, Math.max(3, rawDur)) : 10;
      const notif = new Notification({
        title: String(opts?.title || 'CISTek ERP'),
        body: String(opts?.body || ''),
        icon: getAppIconPath(),
        urgency: urgent ? 'critical' : 'normal',
        timeoutType: 'never',
        silent: opts?.silent === false ? false : true,
      });
      activeDesktopNotifs.add(notif);
      let timer = null;
      const cleanup = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        activeDesktopNotifs.delete(notif);
      };
      notif.on('click', () => {
        cleanup();
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      });
      notif.on('close', cleanup);
      notif.show();
      if (!urgent) {
        timer = setTimeout(() => {
          try {
            notif.close();
          } catch {
            // Ignore close failure
          }
          cleanup();
        }, durationSec * 1000);
      }
    }
    if (mainWindow && !mainWindow.isFocused()) {
      mainWindow.flashFrame(true);
    }
  } catch (err) {
    appendLog(`[NOTIFY ERROR] ${err.message}\n`);
  }
}

ipcMain.on('cistek-notify', (_event, opts) => showDesktopNotification(opts));
ipcMain.on('cistek-show-notification', (_event, opts) => showDesktopNotification(opts));

ipcMain.handle('cistek-open-external', async (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

ipcMain.handle('cistek-get-info', () => ({
  serverUrl: activeServerUrl,
  logPath: getLogPath(),
  dataDir: getDataDir(),
  version: app.getVersion(),
  isPackaged: app.isPackaged,
  isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
}));

ipcMain.on('cistek-retry-boot', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    void bootAndLoad(mainWindow);
  }
});

let updateInProgress = false;
const MAX_DESKTOP_UPDATE_BYTES = 600 * 1024 * 1024;
const PORTABLE_SWAP_PS1 =
  'param() ' +
  '$oldPid = [int]$env:CISTEK_OLD_PID; ' +
  '$src = $env:CISTEK_SRC; ' +
  '$dst = $env:CISTEK_DST; ' +
  'if (-not $src -or -not $dst) { exit 1 }; ' +
  'for ($i = 0; $i -lt 90; $i++) { ' +
  '  if (-not (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) { break }; ' +
  '  Start-Sleep -Milliseconds 500; ' +
  '}; ' +
  '$copied = $false; ' +
  'for ($j = 0; $j -lt 25; $j++) { ' +
  '  try { Copy-Item -LiteralPath $src -Destination $dst -Force -ErrorAction Stop; $copied = $true; break } ' +
  '  catch { Start-Sleep -Milliseconds 500 } ' +
  '}; ' +
  'if ($copied -and (Test-Path -LiteralPath $dst)) { Start-Process -FilePath $dst }';

function getUpdatesDir() {
  const dir = path.resolve(app.getPath('userData'), 'cistek-updates');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getUpdateStatePath() {
  return path.join(getUpdatesDir(), 'state.json');
}

function normalizeSemver(raw) {
  const m = String(raw || '').trim().replace(/^v/i, '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return '0.0.0';
  return `${parseInt(m[1], 10) || 0}.${parseInt(m[2], 10) || 0}.${parseInt(m[3] || '0', 10) || 0}`;
}

function compareSemver(a, b) {
  const pa = normalizeSemver(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeSemver(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) {
      return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
  }
  return 0;
}

function readUpdateState() {
  try {
    const p = getUpdateStatePath();
    if (!fs.existsSync(p)) return null;
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    return raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

function writeUpdateState(state) {
  try {
    fs.writeFileSync(getUpdateStatePath(), JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    appendLog(`[UPDATE STATE WRITE ERROR] ${err.message}\n`);
  }
}

function clearUpdateState() {
  try {
    const p = getUpdateStatePath();
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // Ignore cleanup error
  }
}

function getInjectedKeysPath() {
  return path.join(getUpdatesDir(), 'injected-keys.json');
}

function readInjectedKeys() {
  try {
    const p = getInjectedKeysPath();
    if (!fs.existsSync(p)) return {};
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeInjectedKeys(map) {
  try {
    fs.writeFileSync(getInjectedKeysPath(), JSON.stringify(map, null, 2), 'utf8');
    return true;
  } catch (err) {
    appendLog(`[INJECTED KEYS WRITE ERROR] ${err.message}\n`);
    return false;
  }
}

function isUpdateKeyInjected(key) {
  if (!key || typeof key !== 'string') return false;
  const map = readInjectedKeys();
  return Boolean(map[key.trim()]);
}

function markUpdateKeyInjectedOnDisk(key, meta = {}) {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return false;
  const map = readInjectedKeys();
  map[cleanKey] = {
    injectedAt: Date.now(),
    version: String(meta.version || ''),
    releaseId: String(meta.releaseId || ''),
    sha256: String(meta.sha256 || '').toLowerCase(),
  };
  return writeInjectedKeys(map);
}

ipcMain.handle('cistek-get-injected-keys', () => {
  const map = readInjectedKeys();
  return Object.keys(map);
});

ipcMain.handle('cistek-mark-key-injected', (_event, opts) => {
  const ok = markUpdateKeyInjectedOnDisk(opts?.key, {
    version: opts?.version,
    releaseId: opts?.releaseId,
    sha256: opts?.sha256,
  });
  return { ok };
});

function cleanupUpdateArtifactsOnBoot() {
  try {
    const updatesDir = getUpdatesDir();
    const state = readUpdateState();
    const currentVer = app.getVersion();
    let upgraded = false;

    if (state && state.version && compareSemver(currentVer, state.version) >= 0) {
      appendLog(`Actualización confirmada a v${currentVer}; limpiando estado de actualización.\n`);
      clearUpdateState();
      upgraded = true;
    }

    const now = Date.now();
    const maxAgeMs = 24 * 60 * 60 * 1000;
    const keepShaPrefix = !upgraded && state && typeof state.sha256 === 'string' && state.sha256.length >= 12
      ? `upd_${state.sha256.slice(0, 12)}_`
      : '';

    for (const entry of fs.readdirSync(updatesDir)) {
      if (!entry.startsWith('upd_') || !entry.toLowerCase().endsWith('.exe')) continue;
      if (keepShaPrefix && entry.startsWith(keepShaPrefix)) continue;
      const full = path.join(updatesDir, entry);
      try {
        const st = fs.statSync(full);
        if (upgraded || now - st.mtimeMs > maxAgeMs) {
          fs.unlinkSync(full);
        }
      } catch {
        // Ignore locked/missing file
      }
    }
  } catch {
    // Ignore cleanup failures
  }
}

function verifyLocalInstaller(filePath, expectedSha256) {
  return new Promise((resolve) => {
    try {
      if (!fs.existsSync(filePath)) {
        resolve(false);
        return;
      }
      const stat = fs.statSync(filePath);
      if (stat.size < 1024 || stat.size > MAX_DESKTOP_UPDATE_BYTES) {
        resolve(false);
        return;
      }
      const fd = fs.openSync(filePath, 'r');
      const header = Buffer.alloc(2);
      fs.readSync(fd, header, 0, 2, 0);
      fs.closeSync(fd);
      if (header[0] !== 0x4d || header[1] !== 0x5a) {
        resolve(false);
        return;
      }
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('error', () => resolve(false));
      stream.on('end', () => {
        const actualHex = hash.digest('hex');
        const a = Buffer.from(actualHex, 'hex');
        const b = Buffer.from(expectedSha256, 'hex');
        resolve(a.length === b.length && crypto.timingSafeEqual(a, b));
      });
    } catch {
      resolve(false);
    }
  });
}

function sendUpdateProgress(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('cistek-update-progress', payload);
    }
  } catch {
    // Ignore renderer disposed
  }
}

function isSafeUpdateUrl(rawUrl, requireDownloadPath) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === '169.254.169.254' || host.startsWith('169.254.') || host === 'metadata.google.internal') {
      return false;
    }
    if (requireDownloadPath && !parsed.pathname.startsWith('/api/updates/download/')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function downloadFileWithSha256(urlStr, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    if (!isSafeUpdateUrl(urlStr, redirectsLeft === 5)) {
      reject(new Error('URL de actualización no permitida.'));
      return;
    }
    const parsed = new URL(urlStr);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      parsed,
      {
        headers: {
          'User-Agent': `CISTek-ERP-Updater/${app.getVersion()}`,
          Accept: 'application/octet-stream',
        },
        timeout: 60_000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          downloadFileWithSha256(nextUrl, destPath, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`El servidor respondió con estado HTTP ${status} al descargar.`));
          return;
        }

        const totalBytes = Number(res.headers['content-length'] || 0) || 0;
        if (totalBytes > MAX_DESKTOP_UPDATE_BYTES) {
          res.resume();
          reject(new Error('El instalador excede el tamaño máximo permitido.'));
          return;
        }

        const hash = crypto.createHash('sha256');
        const out = fs.createWriteStream(destPath);
        let receivedBytes = 0;
        let firstTwoBytes = Buffer.alloc(0);
        let lastEmit = 0;

        const fail = (err) => {
          res.destroy();
          out.destroy();
          try {
            if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
          } catch {
            // Ignore cleanup failure
          }
          reject(err);
        };

        res.on('data', (chunk) => {
          if (firstTwoBytes.length < 2 && chunk.length > 0) {
            firstTwoBytes = Buffer.concat([firstTwoBytes, chunk]).subarray(0, 2);
          }
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_DESKTOP_UPDATE_BYTES) {
            fail(new Error('La descarga superó el límite máximo permitido.'));
            return;
          }
          hash.update(chunk);
          if (!out.write(chunk)) {
            res.pause();
            out.once('drain', () => res.resume());
          }
          const now = Date.now();
          if (now - lastEmit >= 180 || (totalBytes > 0 && receivedBytes === totalBytes)) {
            lastEmit = now;
            const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0;
            sendUpdateProgress({
              stage: 'downloading',
              percent,
              receivedBytes,
              totalBytes,
              message: `Descargando actualización... ${percent}%`,
            });
          }
        });

        res.on('end', () => {
          out.end(() => {
            resolve({
              sha256: hash.digest('hex'),
              receivedBytes,
              isMz: Boolean(firstTwoBytes && firstTwoBytes.length >= 2 && firstTwoBytes[0] === 0x4d && firstTwoBytes[1] === 0x5a),
            });
          });
        });

        res.on('error', fail);
        out.on('error', fail);
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Tiempo de espera agotado descargando la actualización.'));
    });
    req.on('error', reject);
  });
}

ipcMain.handle('cistek-install-update', async (_event, opts) => {
  if (updateInProgress) {
    return { ok: false, error: 'Ya hay una actualización en progreso.' };
  }
  const url = String(opts?.url || '');
  const expectedSha256 = String(opts?.sha256 || '').trim().toLowerCase();
  const targetVersion = String(opts?.version || '').trim();
  const releaseId = String(opts?.releaseId || '').trim();
  const rawUpdateKey = String(opts?.updateKey || '').trim();
  const effectiveUpdateKey = rawUpdateKey || (expectedSha256.length >= 12 ? `uk_${expectedSha256.slice(0, 12)}` : releaseId);
  const variant = opts?.variant === 'portable' ? 'portable' : 'setup';
  const silent = opts?.silent !== false;
  const force = Boolean(opts?.force);
  const rawName = String(opts?.fileName || 'CISTek-ERP-Update.exe');
  const safeBase = path.basename(rawName).replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80);
  const safeName = safeBase.toLowerCase().endsWith('.exe') ? safeBase : `${safeBase}.exe`;

  if (!isSafeUpdateUrl(url, true)) {
    return { ok: false, error: 'La dirección de descarga no es válida.' };
  }
  if (!/^[a-f0-9]{64}$/.test(expectedSha256)) {
    return { ok: false, error: 'Falta la huella criptográfica SHA-256 de la actualización.' };
  }

  // Single-shot per-modification key check: if this key was already injected on an earlier run,
  // never download, install, or restart again.
  if (!force && effectiveUpdateKey && isUpdateKeyInjected(effectiveUpdateKey)) {
    return {
      ok: false,
      alreadyInjected: true,
      loopPrevented: true,
      error: `Esta actualización (${effectiveUpdateKey}) ya fue inyectada en este equipo. No se volverá a descargar ni instalar.`,
    };
  }

  const currentVersion = app.getVersion();
  const portableTarget = process.env.PORTABLE_EXECUTABLE_FILE
    ? path.resolve(process.env.PORTABLE_EXECUTABLE_FILE)
    : '';
  const isRunningPortable = Boolean(
    portableTarget && portableTarget.toLowerCase().endsWith('.exe') && fs.existsSync(portableTarget)
  );

  // Prevent automatic infinite loops when the previous restart left the app on the same version
  const prevState = readUpdateState();
  if (!force && silent) {
    if (targetVersion && compareSemver(targetVersion, currentVersion) === 0) {
      return {
        ok: false,
        loopPrevented: true,
        error: `Este equipo ya tiene instalada la versión v${currentVersion}. Se pausó la instalación automática para evitar un bucle.`,
      };
    }
    const sameAttemptedRelease =
      prevState &&
      ((prevState.sha256 && prevState.sha256 === expectedSha256) ||
        (releaseId && prevState.releaseId && prevState.releaseId === releaseId) ||
        (targetVersion && prevState.version && compareSemver(prevState.version, targetVersion) === 0));

    if (
      sameAttemptedRelease &&
      (prevState.attempts || 0) >= 1 &&
      compareSemver(currentVersion, prevState.appVersionBefore || currentVersion) <= 0
    ) {
      return {
        ok: false,
        loopPrevented: true,
        error: `Se pausó la instalación automática para evitar un bucle: ya se intentó instalar v${targetVersion || prevState.version} y el equipo sigue reportando v${currentVersion}.`,
      };
    }
    if (app.isPackaged && isRunningPortable && variant !== 'portable') {
      return {
        ok: false,
        loopPrevented: true,
        error:
          'Estás usando la versión Portable (.exe), pero la actualización publicada es el instalador Setup. Sube o selecciona la versión Portable para actualizar automáticamente sin bucle.',
      };
    }
  }

  const updatesDir = getUpdatesDir();
  const destPath = path.resolve(updatesDir, `upd_${expectedSha256.slice(0, 12)}_${safeName}`);
  if (!destPath.startsWith(updatesDir + path.sep)) {
    return { ok: false, error: 'Ruta de destino inválida.' };
  }

  updateInProgress = true;
  let reusedCached = false;
  try {
    reusedCached = await verifyLocalInstaller(destPath, expectedSha256);

    if (reusedCached) {
      sendUpdateProgress({
        stage: 'verifying',
        percent: 100,
        message: 'Instalador verificado en caché local. Preparando...',
      });
    } else {
      sendUpdateProgress({
        stage: 'downloading',
        percent: 0,
        receivedBytes: 0,
        totalBytes: 0,
        message: 'Iniciando descarga segura...',
      });

      const dl = await downloadFileWithSha256(url, destPath);

      sendUpdateProgress({
        stage: 'verifying',
        percent: 100,
        receivedBytes: dl.receivedBytes,
        totalBytes: dl.receivedBytes,
        message: 'Verificando integridad SHA-256 y firma PE...',
      });

      const a = Buffer.from(dl.sha256, 'hex');
      const b = Buffer.from(expectedSha256, 'hex');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || !dl.isMz) {
        try {
          if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        } catch {
          // Ignore cleanup failure
        }
        sendUpdateProgress({ stage: 'error', percent: 0, message: 'Verificación de integridad fallida.' });
        return {
          ok: false,
          error: 'El archivo descargado no coincide con la verificación SHA-256 o no es un .exe válido. Fue descartado.',
        };
      }
    }

    if (process.platform !== 'win32' || !app.isPackaged) {
      sendUpdateProgress({
        stage: 'done',
        percent: 100,
        message: 'Descargado y verificado (modo desarrollo).',
      });
      return {
        ok: true,
        devMode: true,
        filePath: destPath,
        message: 'Instalador descargado y verificado. En Windows empaquetado se aplica automáticamente.',
      };
    }

    // Safety snapshot of all ERP JSON data (users, companies, POS, inventory, chat, calendar, notes, etc.)
    // cistek-data already lives outside the install folder, and this adds an extra rollback copy.
    try {
      const dataDir = getDataDir();
      const backupRoot = path.join(app.getPath('userData'), 'cistek-data-backups');
      fs.mkdirSync(backupRoot, { recursive: true });
      const snapName = `pre_update_v${normalizeSemver(currentVersion)}_to_v${normalizeSemver(targetVersion || currentVersion)}_${Date.now()}`;
      const snapDir = path.join(backupRoot, snapName);
      let backedUpFiles = 0;

      const copyJsonTree = (srcDir, dstDir, depth = 0) => {
        if (depth > 5 || !fs.existsSync(srcDir)) return;
        const entries = fs.readdirSync(srcDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isSymbolicLink()) continue;
          const srcPath = path.join(srcDir, entry.name);
          const dstPath = path.join(dstDir, entry.name);
          if (entry.isDirectory()) {
            // Skip giant binary uploads folder — uploads stay untouched inside cistek-data
            if (depth === 0 && entry.name === 'uploads') continue;
            copyJsonTree(srcPath, dstPath, depth + 1);
          } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
            fs.mkdirSync(dstDir, { recursive: true });
            fs.copyFileSync(srcPath, dstPath);
            backedUpFiles += 1;
          }
        }
      };

      copyJsonTree(dataDir, snapDir, 0);
      fs.mkdirSync(snapDir, { recursive: true });
      fs.writeFileSync(
        path.join(snapDir, 'manifest.json'),
        JSON.stringify(
          {
            createdAt: new Date().toISOString(),
            fromVersion: currentVersion,
            toVersion: targetVersion || '',
            releaseId,
            backedUpFiles,
          },
          null,
          2
        ),
        'utf8'
      );
      appendLog(`Respaldo automático pre-actualización creado (${backedUpFiles} JSON): ${snapDir}\n`);

      // Keep only the latest 3 pre-update backups
      const allSnaps = fs
        .readdirSync(backupRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory() && e.name.startsWith('pre_update_'))
        .map((e) => ({ name: e.name, full: path.join(backupRoot, e.name), mtime: fs.statSync(path.join(backupRoot, e.name)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      for (const old of allSnaps.slice(3)) {
        try {
          fs.rmSync(old.full, { recursive: true, force: true });
        } catch {
          // Ignore old backup cleanup error
        }
      }
    } catch (backupErr) {
      appendLog(`[PRE-UPDATE BACKUP WARN] ${backupErr.message}\n`);
    }

    // Synchronously inject the unique modification key & attempt state BEFORE spawning the installer or exiting.
    // On the next launch, seeing this key immediately skips prompt, download, and installation.
    if (effectiveUpdateKey) {
      markUpdateKeyInjectedOnDisk(effectiveUpdateKey, {
        version: targetVersion || (prevState && prevState.version) || '',
        releaseId,
        sha256: expectedSha256,
      });
    }
    const samePrev = prevState && prevState.sha256 === expectedSha256;
    writeUpdateState({
      releaseId,
      updateKey: effectiveUpdateKey,
      version: targetVersion || (prevState && prevState.version) || '',
      sha256: expectedSha256,
      appVersionBefore: currentVersion,
      attemptedAt: Date.now(),
      attempts: samePrev ? (prevState.attempts || 0) + 1 : 1,
    });

    sendUpdateProgress({
      stage: 'installing',
      percent: 100,
      message: 'Aplicando actualización y reiniciando CISTek ERP...',
    });

    let spawnFailed = false;
    let spawnErrorMsg = '';
    const onSpawnError = (err) => {
      spawnFailed = true;
      spawnErrorMsg = err && err.message ? err.message : 'No se pudo ejecutar el instalador.';
      appendLog(`[UPDATE SPAWN ERROR] ${spawnErrorMsg}\n`);
    };

    if (isRunningPortable && variant === 'portable') {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', PORTABLE_SWAP_PS1],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          shell: false,
          env: {
            ...process.env,
            CISTEK_OLD_PID: String(process.pid),
            CISTEK_SRC: destPath,
            CISTEK_DST: portableTarget,
          },
        }
      );
      child.once('error', onSpawnError);
      child.unref();
    } else {
      const args = silent ? ['/S', '--force-run'] : [];
      const child = spawn(destPath, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: silent,
        shell: false,
      });
      child.once('error', onSpawnError);
      child.unref();
    }

    setTimeout(() => {
      if (spawnFailed) {
        sendUpdateProgress({ stage: 'error', percent: 0, message: spawnErrorMsg });
        return;
      }
      isQuitting = true;
      stopEmbeddedServer();
      app.exit(0);
    }, 650);

    return { ok: true, installing: true };
  } catch (err) {
    if (!reusedCached) {
      try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
      } catch {
        // Ignore cleanup failure
      }
    }
    const msg = err && err.message ? err.message : 'Error al instalar la actualización.';
    appendLog(`[UPDATE ERROR] ${msg}\n`);
    sendUpdateProgress({ stage: 'error', percent: 0, message: msg });
    return { ok: false, error: msg };
  } finally {
    updateInProgress = false;
  }
});

ipcMain.handle('cistek-relaunch', () => {
  isQuitting = true;
  stopEmbeddedServer();
  app.relaunch();
  app.exit(0);
  return true;
});

function getKioskStatePath() {
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'cistek-kiosk-state.json');
}

function loadKioskState() {
  try {
    const raw = fs.readFileSync(getKioskStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Boolean(parsed && parsed.locked);
  } catch {
    return false;
  }
}

function saveKioskState(locked) {
  try {
    fs.writeFileSync(
      getKioskStatePath(),
      JSON.stringify({ locked: Boolean(locked), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    appendLog(`[KIOSK SAVE ERROR] ${err.message}\n`);
  }
}

function applyKioskLock(win, locked) {
  kioskLocked = Boolean(locked);
  if (!win || win.isDestroyed()) return;
  try {
    if (kioskLocked) {
      win.setFullScreen(true);
      win.setKiosk(true);
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setMenuBarVisibility(false);
    } else {
      win.setAlwaysOnTop(false);
      win.setKiosk(false);
      win.setFullScreen(false);
    }
  } catch (err) {
    appendLog(`[KIOSK APPLY ERROR] ${err.message}\n`);
  }
}

kioskLocked = loadKioskState();

ipcMain.handle('cistek-get-kiosk-state', () => ({
  locked: kioskLocked,
  platform: process.platform,
  supported: true,
}));

ipcMain.handle('cistek-set-kiosk-lock', (_event, locked) => {
  const next = Boolean(locked);
  saveKioskState(next);
  applyKioskLock(mainWindow, next);
  return { ok: true, locked: kioskLocked };
});

ipcMain.handle('cistek-shutdown-system', async () => {
  isQuitting = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setKiosk(false);
    } catch {
      // Ignore
    }
  }
  stopEmbeddedServer();

  const tryPowerOff = (cmd, args) =>
    new Promise((resolve) => {
      try {
        const proc = execFile(cmd, args, { windowsHide: true }, (err) => {
          resolve(!err);
        });
        proc.on('error', () => resolve(false));
      } catch {
        resolve(false);
      }
    });

  let ok = false;
  if (process.platform === 'win32') {
    ok = await tryPowerOff('shutdown', ['/s', '/t', '3']);
  } else if (process.platform === 'linux') {
    ok = await tryPowerOff('shutdown', ['-h', 'now']);
    if (!ok) {
      ok = await tryPowerOff('systemctl', ['poweroff']);
    }
  } else if (process.platform === 'darwin') {
    ok = await tryPowerOff('osascript', ['-e', 'tell app "System Events" to shut down']);
  }

  if (ok) {
    setTimeout(() => {
      app.exit(0);
    }, 600);
    return { ok: true };
  }
  isQuitting = false;
  return {
    ok: false,
    error: 'No se pudo apagar el equipo automáticamente (requiere permisos de administrador del sistema).',
  };
});

function getLocalIpv4Broadcasts() {
  const selfIps = new Set(['127.0.0.1']);
  const broadcasts = new Set(['255.255.255.255']);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family !== 'IPv4' || ni.internal || ni.address.startsWith('169.254.')) continue;
      selfIps.add(ni.address);
      if (ni.netmask) {
        const ipParts = ni.address.split('.').map(Number);
        const maskParts = ni.netmask.split('.').map(Number);
        if (ipParts.length === 4 && maskParts.length === 4) {
          const bcast = ipParts.map((p, i) => (p | (~maskParts[i] & 255))).join('.');
          broadcasts.add(bcast);
        }
      }
    }
  }
  return { selfIps, broadcasts: Array.from(broadcasts) };
}

ipcMain.handle('cistek-discover-servers', (_event, timeoutMs = 1800) => {
  const clampedMs = Math.max(600, Math.min(4000, Number(timeoutMs) || 1800));
  return new Promise((resolve) => {
    const found = new Map();
    const { selfIps, broadcasts } = getLocalIpv4Broadcasts();
    let sock;
    try {
      sock = dgram.createSocket('udp4');
    } catch {
      resolve([]);
      return;
    }

    const finish = () => {
      try {
        sock.close();
      } catch {
        // Ignore
      }
      resolve(Array.from(found.values()));
    };

    const timer = setTimeout(finish, clampedMs);
    let pingTimer = null;

    sock.on('error', () => {
      clearTimeout(timer);
      if (pingTimer) clearTimeout(pingTimer);
      finish();
    });

    sock.on('message', (msg, rinfo) => {
      try {
        const data = JSON.parse(msg.toString('utf8'));
        if (!data || data.app !== 'cistek-erp') return;
        const port = Number(data.port) || 3000;
        const ip = rinfo.address;
        const url = `http://${ip}:${port}`;
        if (!found.has(url)) {
          found.set(url, {
            url,
            host: String(data.host || ip).slice(0, 64),
            version: String(data.version || '3.0.0').slice(0, 24),
            isSelf: selfIps.has(ip),
          });
        }
      } catch {
        // Ignore malformed UDP replies
      }
    });

    const sendPing = () => {
      const payload = Buffer.from('CISTEK_ERP_DISCOVER', 'utf8');
      for (const addr of broadcasts) {
        try {
          sock.send(payload, 0, payload.length, 41234, addr);
        } catch {
          // Ignore send failure
        }
      }
    };

    sock.bind(0, '0.0.0.0', () => {
      try {
        sock.setBroadcast(true);
        sendPing();
        pingTimer = setTimeout(sendPing, 600);
      } catch {
        clearTimeout(timer);
        if (pingTimer) clearTimeout(pingTimer);
        finish();
      }
    });
  });
});

async function bootAndLoad(win) {
  const remoteTarget = process.env.CISTEK_SERVER_URL && process.env.CISTEK_SERVER_URL.trim();
  if (remoteTarget) {
    activeServerUrl = remoteTarget;
    try {
      await win.loadURL(remoteTarget);
    } catch (err) {
      await win.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(
          buildErrorHtml('No se pudo conectar al servidor remoto', `${remoteTarget}\n${err.message}`)
        )}`
      );
    }
    return;
  }

  try {
    stopEmbeddedServer();
    const { port, reuseExisting } = await resolveTargetPort();
    if (!reuseExisting) {
      startEmbeddedServer(port);
      await waitForServer(port, 20000);
    }
    const targetUrl = await resolveBrowserUrl(port);
    activeServerUrl = targetUrl;
    await win.loadURL(targetUrl);
  } catch (err) {
    appendLog(`[BOOT ERROR] ${err.stack || err.message}\n`);
    await win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        buildErrorHtml('Error al iniciar CISTek ERP', err.message || 'No se pudo iniciar el servidor local.')
      )}`
    );
  }
}

function isAllowedPopupUrl(urlStr) {
  if (!urlStr || urlStr === 'about:blank') return true;
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === 'accounts.google.com' ||
      host.endsWith('.google.com') ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app') ||
      host.endsWith('.googleapis.com')
    );
  } catch {
    return false;
  }
}

async function createWindow() {
  const allowedPermissions = new Set([
    'notifications',
    'media',
    'audioCapture',
    'videoCapture',
    'fullscreen',
    'clipboard-read',
    'clipboard-sanitized-write',
    'openExternal',
  ]);

  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.has(permission));
  });

  if (typeof session.defaultSession.setPermissionCheckHandler === 'function') {
    session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
      return allowedPermissions.has(permission);
    });
  }

  const cleanUa = getCleanChromeUserAgent();
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://accounts.google.com/*', 'https://*.firebaseapp.com/*', 'https://*.googleapis.com/*'] },
    (details, callback) => {
      details.requestHeaders['User-Agent'] = cleanUa;
      callback({ requestHeaders: details.requestHeaders });
    }
  );

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#0f172a',
    title: "CISTek's ERP Corporativo",
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  if (kioskLocked) {
    applyKioskLock(mainWindow, true);
  }

  mainWindow.on('close', (e) => {
    if (kioskLocked && !isQuitting) {
      e.preventDefault();
      try {
        mainWindow.focus();
      } catch {
        // Ignore focus error
      }
    }
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!kioskLocked) return;
    const key = String(input.key || '').toLowerCase();
    const isAltF4 = input.alt && key === 'f4';
    const isCtrlClose = (input.control || input.meta) && (key === 'w' || key === 'q');
    const isF11 = key === 'f11';
    const isEsc = key === 'escape';
    const isAltTab = input.alt && key === 'tab';
    if (isAltF4 || isCtrlClose || isF11 || isEsc || isAltTab) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          backgroundColor: '#0f172a',
          icon: getAppIconPath(),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-create-window', (childWin) => {
    childWin.webContents.setUserAgent(cleanUa);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(
      '<!doctype html><html lang="es"><head><meta charset="utf-8"><style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;font-size:14px;}</style></head><body>Iniciando CISTek ERP...</body></html>'
    )}`
  );

  await bootAndLoad(mainWindow);
}

app.whenReady().then(() => {
  if (!gotTheLock) return;
  cleanupUpdateArtifactsOnBoot();
  void createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  stopEmbeddedServer();
});

app.on('window-all-closed', () => {
  isQuitting = true;
  stopEmbeddedServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

process.on('exit', () => {
  stopEmbeddedServer();
});
