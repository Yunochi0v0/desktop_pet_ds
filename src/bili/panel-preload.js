'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('biliPanel', {
  getState: () => ipcRenderer.invoke('bili:panel-state'),
  watchOne: (payload) => ipcRenderer.invoke('bili:watch-one', payload),
  stopWatch: () => ipcRenderer.invoke('bili:stop-watch'),
  removeComment: (payload) => ipcRenderer.invoke('bili:remove-comment', payload),
  removeDynamic: (payload) => ipcRenderer.invoke('bili:remove-dynamic', payload),
  pullInbox: () => ipcRenderer.invoke('bili:pull-inbox'),
  replyInbox: (payload) => ipcRenderer.invoke('bili:reply-inbox', payload),
  ignoreInbox: (payload) => ipcRenderer.invoke('bili:ignore-inbox', payload),
  close: () => ipcRenderer.send('bili:panel-close'),
  onState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('bili:state', listener);
    return () => ipcRenderer.removeListener('bili:state', listener);
  },
});
