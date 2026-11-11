'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('panel', {
  name: new URLSearchParams(location.search).get('name') || 'usage',
  usage: () => ipcRenderer.invoke('hall:usage'),
  notices: () => ipcRenderer.invoke('hall:notices'),
  clearNotices: () => ipcRenderer.invoke('hall:notices-clear'),
  playText: (id) => ipcRenderer.invoke('hall:play-text', String(id || '')),
  playSignals: () => ipcRenderer.invoke('hall:play-signals'),
  recommend: (payload) => ipcRenderer.invoke('hall:recommend', payload || {}),
  copyText: (text) => ipcRenderer.invoke('hall:copy-text', { text: String(text || '') }),
  close: () => ipcRenderer.send('hall:panel-close'),
  onRefresh: (cb) => {
    const fn = () => cb();
    ipcRenderer.on('panel:refresh', fn);
    return () => ipcRenderer.removeListener('panel:refresh', fn);
  },
});
