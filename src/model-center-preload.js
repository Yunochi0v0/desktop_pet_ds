// =============================================================================
// 模型中心 · 专用 preload
//
// 只给模型窗口需要的通道：
//   · 模型条目读写 / 切换
//   · 立绘选择（主进程弹系统对话框并复制文件）
//   · 当前模型 Key 的读写（仍走加密存储，页面拿不到别的模型的 Key）
//   · 人格导入导出（复用 pet-persona:*，但只导出当前模型）
//
// 不暴露 sys-* 文件能力、不暴露桌宠状态存储 —— 模型窗口不需要它们。
// =============================================================================

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('modelAPI', {
  list: () => ipcRenderer.invoke('pet-models:list'),
  get: (id) => ipcRenderer.invoke('pet-models:get', id),
  getActive: () => ipcRenderer.invoke('pet-models:get-active'),
  setActive: (id) => ipcRenderer.invoke('pet-models:set-active', id),
  save: (input) => ipcRenderer.invoke('pet-models:save', input),
  remove: (id, options) => ipcRenderer.invoke('pet-models:delete', {
    id: String(id || ''),
    deleteMemory: Boolean(options && options.deleteMemory),
  }),
  reorder: (ids) => ipcRenderer.invoke('pet-models:reorder', { ids: Array.isArray(ids) ? ids : [] }),
  test: (input) => ipcRenderer.invoke('pet-models:test', input),
  providers: () => ipcRenderer.invoke('pet-models:providers'),
  pickArt: (payload) => ipcRenderer.invoke('pet-models:pick-art', payload),
  clearArt: (payload) => ipcRenderer.invoke('pet-models:clear-art', payload),
  balance: (id) => ipcRenderer.invoke('ai:balance', id),

  /** Key 的条目名固定为 model:<id>，页面不需要知道存储实现 */
  key: {
    has: (id) => {
      try {
        return ipcRenderer.sendSync('pet-secret:has', `model:${id}`) === true;
      } catch (err) {
        return false;
      }
    },
    set: (id, value) => {
      try {
        return ipcRenderer.sendSync('pet-secret:set', String(value || ''), `model:${id}`) === true;
      } catch (err) {
        return false;
      }
    },
    clear: (id) => {
      try {
        return ipcRenderer.sendSync('pet-secret:clear', `model:${id}`) === true;
      } catch (err) {
        return false;
      }
    },
  },

  exportModelPersona: (id) => ipcRenderer.invoke('pet-persona:export-model', String(id || '')),
  importModelPersona: (id) => ipcRenderer.invoke('pet-persona:import-model', String(id || '')),

  onChanged(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload || {});
    };
    ipcRenderer.on('pet-models:changed', listener);
    return () => ipcRenderer.removeListener('pet-models:changed', listener);
  },
});

// -----------------------------------------------------------------------------
// 拖放安全：窗口不接受「把文件/链接拖进来导航」
//
// 主进程已经用 will-navigate 拦导航，这里再挡一层默认拖放行为。否则用户拖一张
// 图片/HTML 进来，Chromium 可能先把页面导航走，再触发 will-navigate，体验上已经
// 闪了一下；而且拖放落到输入框时也不该变成「打开文件」。
// -----------------------------------------------------------------------------
function blockDropNavigation() {
  const stop = (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
  };
  ['dragover', 'drop'].forEach((type) => {
    document.addEventListener(type, stop, true);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', blockDropNavigation, { once: true });
} else {
  blockDropNavigation();
}
