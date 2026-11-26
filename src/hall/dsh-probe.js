// =============================================================================
// Prompt Pet · Hall · DSH 输入探针
//
// 作为 WebContentsView 的 preload 注入到用户自己的 DSH 页面里。
// 只做「观察」，不改 DSH 的任何行为：不拦事件、不改 DOM、不发请求。
//
// 为什么不用主进程的 before-input-event：
//   · 那个接口拿不到输入法状态。用中文输入法时，按回车是「选词确认」，
//     主进程看到的就是一个普通 Enter，会把选词当成提交。
//   · 它也看不到鼠标点击发送按钮。
//
// 选择器来自实测的 DSH DOM：
//   输入框  [data-composer-input="true"]（contenteditable，Lexical）
//   发送键  button[aria-label="发送消息"]
//   生成中  同一个按钮的 aria-label 变成「停止生成」
// 用语义属性而不是 hash 类名，主题/版本变了也不至于全废。
// =============================================================================

'use strict';

const { ipcRenderer } = require('electron');

const COMPOSER = '[data-composer-input="true"]';
const SEND_LABEL = '发送消息';
const STOP_SELECTOR = '[aria-label="停止生成"], [aria-label*="停止生成"]';

// 一次操作可能同时触发 keydown 和 click，300ms 内只上报一次
const SUBMIT_DEDUPE_MS = 300;
const BUSY_DEBOUNCE_MS = 250;

let lastSubmitAt = 0;
let lastBusy = null;
let busyTimer = null;

function report(payload) {
  try {
    ipcRenderer.send('hall:dsh-event', payload);
  } catch {
    /* 页面正在卸载时 send 会抛，忽略 */
  }
}

function emitSubmit() {
  const now = Date.now();
  if (now - lastSubmitAt < SUBMIT_DEDUPE_MS) return;
  lastSubmitAt = now;
  report({ type: 'submit' });
}

function insideComposer(node) {
  if (!node || typeof node.closest !== 'function') return false;
  return Boolean(node.closest(COMPOSER));
}

// ---- 回车提交 ----
// capture 阶段监听：即使 DSH 自己 stopPropagation 也能先看到
window.addEventListener(
  'keydown',
  (event) => {
    if (!event || event.key !== 'Enter' || event.shiftKey) return;
    // 输入法正在拼字：这一下回车是「选词」，不是「发送」
    if (event.isComposing || event.keyCode === 229) return;
    if (!insideComposer(event.target)) return;
    emitSubmit();
  },
  true
);

// ---- 鼠标点发送按钮 ----
window.addEventListener(
  'click',
  (event) => {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const button = target.closest('button');
    if (!button) return;
    // 生成中同一颗按钮会变成「停止生成」，点它不该算一次提交
    if (button.getAttribute('aria-label') !== SEND_LABEL) return;
    emitSubmit();
  },
  true
);

// ---- 真实生成状态 ----
// 不看网络、不猜文案：DSH 在生成时会把发送键换成「停止生成」，
// 这颗按钮在不在，就是最直接的在跑信号。
function readBusy() {
  try {
    return Boolean(document.querySelector(STOP_SELECTOR));
  } catch {
    return false;
  }
}

function flushBusy() {
  busyTimer = null;
  const busy = readBusy();
  if (busy === lastBusy) return;
  lastBusy = busy;
  report({ type: 'busy', busy });
}

function scheduleBusyCheck() {
  if (busyTimer) return;
  busyTimer = setTimeout(flushBusy, BUSY_DEBOUNCE_MS);
}

function startObserving() {
  flushBusy();
  const observer = new MutationObserver(scheduleBusyCheck);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-label', 'data-phase'],
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startObserving, { once: true });
} else {
  startObserving();
}

// SPA 切会话时 body 里大段替换，重新兜一次
window.addEventListener(
  'pageshow',
  () => {
    lastBusy = null;
    scheduleBusyCheck();
  },
  { once: false }
);

// ---- 映射器状态转发 ----
// dsh-map.js 跑在页面主世界，只能 window.postMessage 出来；
// preload 在隔离世界，但共享同一个 window 的 message 通道。
window.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data || data.__petMap !== true || !data.state) return;
  try {
    ipcRenderer.send('hall:dsh-map', data.state);
  } catch {
    /* 页面正在卸载 */
  }
});
