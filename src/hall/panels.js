'use strict';

// 用量 / 通知 / 招式库的独立小窗口。
//
// 为什么不是页面里的浮层：DSH 是 WebContentsView，属于原生图层，
// 永远画在 HTML 上面。浮层要盖住它，只能把视图藏起来 —— 而藏视图会让
// Chromium 停掉那块合成 surface，DSH 页面里正在跑的对话会被打断。
// 独立窗口是系统层级的，天然压在视图上面，不需要动视图。

const path = require('path');
const { BrowserWindow } = require('electron');

const PANEL_DIR = path.join(__dirname, 'panel');

// 尺寸跟原来的浮层卡片对齐（style.css 里的 width / max-height）
const TOP_RIGHT = {
  notices: { width: 340, height: 430 },
  usage: { width: 372, height: 560 },
};

const wins = new Map();

function alive(win) {
  return Boolean(win) && !win.isDestroyed();
}

function contentOf(hallWindow) {
  try {
    return hallWindow.getContentBounds();
  } catch {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
}

function place(name, win, hallWindow, ctx) {
  if (!alive(win) || !alive(hallWindow)) return;
  const b = contentOf(hallWindow);

  if (name === 'plays') {
    // 尺寸全部来自渲染层实测的 CSS 矩形，别再拿主进程缓存的那份：
    // 窗口刚显示或刚改过尺寸时，那份是上一帧的。
    const vp = (ctx && ctx.viewport) || {};
    const slot = (ctx && ctx.slot) || {};
    // 横向对齐笔记本屏幕区域（不是整个工作台）：左边是笔记本栏，
    // 抽屉要和屏幕左右边齐，视觉上才是"从屏幕下方抽出来"。
    const slotX = Number(slot.x);
    const slotW = Number(slot.width);
    const width = Math.round(slotW > 0 ? slotW : Number(vp.width) || b.width);
    const x = Math.round(b.x + (Number.isFinite(slotX) ? slotX : 0));
    const height0 = Math.round(Number(vp.height) || b.height);
    const slotY = Number(slot.y) || 0;
    const slotH = Number(slot.height) || 0;
    // 顶边落在屏幕区域「下 44%」处（即屏高的 56%），底边贴工作台底边
    const top = Math.round(b.y + slotY + slotH * 0.56);
    const bottom = Math.round(b.y + height0);
    const height = Math.max(240, bottom - top);
    win.setBounds({ x, y: bottom - height, width, height });
    if (process.env.PET_PANEL_DEBUG) {
      console.log('[panel:plays]', JSON.stringify({
        b, vp, slot,
        zoom: hallWindow.webContents.getZoomFactor(),
        final: { x, y: bottom - height, width, height },
        actual: win.getBounds(),
      }));
    }
    return;
  }

  const size = TOP_RIGHT[name] || TOP_RIGHT.notices;
  const a = (ctx && ctx.anchor) || {};
  const right = b.x + (Number(a.x) || 0) + (Number(a.width) || 0);
  const y = b.y + (Number(a.y) || 0) + (Number(a.height) || 0) + 8;
  win.setBounds({
    x: Math.round(right - size.width),
    y: Math.round(y),
    width: size.width,
    height: size.height,
  });
}

function create(name, hallWindow) {
  const win = new BrowserWindow({
    parent: hallWindow,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    // Windows 上不加这个会多出一个任务栏条目
    skipTaskbar: true,
    show: false,
    hasShadow: true,
    roundedCorners: true,
    webPreferences: {
      preload: path.join(PANEL_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadFile(path.join(PANEL_DIR, 'index.html'), { query: { name } });
  win.on('closed', () => {
    if (wins.get(name) === win) wins.delete(name);
  });
  // 弹窗只是个小工具窗，不要它抢走菜单/快捷键
  win.setMenuBarVisibility(false);
  return win;
}

function waitReady(win) {
  if (win.webContents.isLoading() === false) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => resolve();
    win.webContents.once('did-finish-load', done);
    // 加载失败也别把整个流程挂死
    win.webContents.once('did-fail-load', done);
    setTimeout(done, 4000);
  });
}

async function open(name, hallWindow, ctx) {
  if (!alive(hallWindow)) return { ok: false, message: '工作台没打开' };

  // 三个窗口互斥：它们都会压在主界面上，同时开只会互相挡
  for (const key of Array.from(wins.keys())) {
    if (key !== name) close(key);
  }

  const existing = wins.get(name);
  if (alive(existing)) {
    place(name, existing, hallWindow, ctx);
    existing.show();
    existing.focus();
    if (name !== 'plays') existing.webContents.send('panel:refresh');
    return { ok: true, reused: true };
  }

  const win = create(name, hallWindow);
  wins.set(name, win);
  await waitReady(win);
  if (!alive(win)) return { ok: false, message: '弹窗已关闭' };
  place(name, win, hallWindow, ctx);
  win.show();
  win.focus();
  return { ok: true };
}

function close(name) {
  const win = wins.get(name);
  if (alive(win)) win.close();
  wins.delete(name);
}

function closeAll() {
  for (const name of Array.from(wins.keys())) close(name);
}

function reposition(name, hallWindow, ctx) {
  const win = wins.get(name);
  if (alive(win)) place(name, win, hallWindow, ctx);
}

function repositionAll(hallWindow, ctx) {
  for (const [name, win] of wins) {
    if (alive(win)) place(name, win, hallWindow, ctx);
  }
}

function isOpen(name) {
  return alive(wins.get(name));
}

module.exports = { open, close, closeAll, reposition, repositionAll, isOpen };
