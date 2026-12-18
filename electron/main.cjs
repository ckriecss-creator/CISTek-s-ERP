const { app, BrowserWindow, Notification, ipcMain, session } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

app.setAppUserModelId('com.cistek.erp');

let mainWindow = null;
let serverProc = null;

function waitForServer(url, retries = 40) {
  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on('error', () => {
          if (n <= 0) reject(new Error('El servidor interno no respondió a tiempo.'));
          else setTimeout(() => attempt(n - 1), 300);
        });
    };
    attempt(retries);
  });
}

function startEmbeddedServer() {
  const isPackaged = app.isPackaged;
  const rootDir = isPackaged ? process.resourcesPath : path.join(__dirname, '..');
  const bundledServer = path.join(rootDir, 'dist-server', 'server.cjs');
  const dataDir = path.join(app.getPath('userData'), 'cistek-data');

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '3000',
    CISTEK_DATA_DIR: dataDir,
    ELECTRON_RUN_AS_NODE: '1',
  };

  serverProc = spawn(process.execPath, [bundledServer], {
    cwd: rootDir,
    env,
    stdio: 'pipe',
  });

  serverProc.on('error', (err) => {
    console.error('Error iniciando backend CISTek:', err);
  });
}

async function createWindow() {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['notifications', 'media', 'audioCapture', 'fullscreen', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'CISTek ERP Corporativo',
    icon: path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  try {
    await waitForServer('http://127.0.0.1:3000/api/auth/status');
    await mainWindow.loadURL('http://127.0.0.1:3000');
  } catch (err) {
    console.error(err);
    await mainWindow.loadURL('http://127.0.0.1:3000');
  }
}

app.whenReady().then(() => {
  ipcMain.on('cistek-show-notification', (_event, payload = {}) => {
    try {
      if (!Notification.isSupported()) return;
      const durationSec = Math.max(3, Math.min(60, Number(payload.durationSeconds || 10)));
      const notif = new Notification({
        title: String(payload.title || "CISTek's ERP"),
        body: String(payload.body || ''),
        icon: path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
        silent: false,
        urgency: payload.urgent ? 'critical' : 'normal',
        timeoutType: 'never',
      });
      notif.on('click', () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      });
      notif.show();
      if (!payload.urgent) {
        setTimeout(() => {
          try {
            notif.close();
          } catch {
            // Ignore
          }
        }, durationSec * 1000);
      }
    } catch (err) {
      console.error('Notification error:', err);
    }
  });

  startEmbeddedServer();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (serverProc) {
    serverProc.kill();
    serverProc = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
