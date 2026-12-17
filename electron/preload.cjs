const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('cistekDesktop', {
  isDesktop: true,
  platform: process.platform,
});
