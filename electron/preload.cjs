const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cistekDesktop', {
  isDesktop: true,
  platform: process.platform,
  showNotification: (payload) => ipcRenderer.send('cistek-show-notification', payload),
});
