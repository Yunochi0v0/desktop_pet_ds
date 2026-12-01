'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('biliSettings', {
  getState: () => ipcRenderer.invoke('bili:get-state'),
  saveSettings: (patch) => ipcRenderer.invoke('bili:save-settings', patch),
  openPanel: () => ipcRenderer.invoke('bili:open-panel'),
  login: () => ipcRenderer.invoke('bili:login'),
  logout: () => ipcRenderer.invoke('bili:logout'),
  close: () => ipcRenderer.send('bili:settings-close'),
  onState: (fn) => {
    if (typeof fn !== 'function') return () => {};
    const handler = (_event, payload) => fn(payload);
    ipcRenderer.on('bili:state', handler);
    return () => ipcRenderer.removeListener('bili:state', handler);
  },
});
