// 「我的计划」窗口的 preload：只开计划相关的通道。
// 这个窗口拿不到 Key、记忆和任意文件读写 —— 只能看计划目录里的 md。
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('planAPI', {
  load: () => ipcRenderer.invoke('plan:load'),
  save: (todos, deletes) => ipcRenderer.invoke('plan:save', todos, deletes),
  reveal: () => ipcRenderer.invoke('plan:reveal'),
  files: (kind) => ipcRenderer.invoke('plan:files', kind),
  clearPending: () => ipcRenderer.invoke('plan:clear-pending'),
  read: (kind, name) => ipcRenderer.invoke('plan:read', kind, name),
  summary: () => ipcRenderer.invoke('plan:summary'),
  trend: () => ipcRenderer.invoke('weekly:trend'),
  day: () => ipcRenderer.invoke('journal:day'),
  note: (text) => ipcRenderer.invoke('journal:note', text),
  onChanged: (cb) => ipcRenderer.on('plan:changed', (_event, items) => cb(items)),
  onSchedule: (cb) => ipcRenderer.on('plan:schedule-changed', () => cb()),
  requestSchedule: () => ipcRenderer.invoke('plan:open-picker'),
  scheduleSave: (text, weekKey) => ipcRenderer.invoke('plan:write-schedule', String(weekKey || ''), String(text || '')),
  scheduleRead: (weekKey) => ipcRenderer.invoke('plan:read-schedule', weekKey),
  memoryList: () => ipcRenderer.invoke('memory:list'),
  digestDelete: (day) => ipcRenderer.invoke('memory:digest-delete', String(day == null ? '' : day)),
  digestClear: () => ipcRenderer.invoke('memory:digest-clear'),
  profileGet: () => ipcRenderer.invoke('memory:profile-get'),
  profileSet: (text) => ipcRenderer.invoke('memory:profile-set', text),
});
