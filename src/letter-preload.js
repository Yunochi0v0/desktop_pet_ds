// =============================================================================
// Prompt Pet - 信件窗口的 preload
//
// 这个窗口只需要两件能力：告诉主进程「用户展开了」和「我关掉了」。
// 不读文件、不发网络请求、不碰存档 —— 暴露面刻意只有这两个方法。
// =============================================================================
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('letterAPI', {
  /** 关闭自己（Esc / 点空白 / 读完点纸都走这里） */
  close() {
    ipcRenderer.send('letter:close');
  },
  /** 记一笔「他看完了」—— 主进程据此写 pet_letter_seen */
  unfolded() {
    ipcRenderer.send('letter:unfolded');
  },
});
