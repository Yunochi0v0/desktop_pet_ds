// =============================================================================
// Prompt Pet · Hall · 生命周期纯逻辑
//
// 这里只放不碰 Electron API 的计算：
//   · 重连退避
//   · 保存的窗口位置是否还落在某块屏幕上
//   · 休息时该吃还是该睡
//
// 单独拆出来是为了能直接用 node 跑测试，不用起 Electron。
// =============================================================================

'use strict';

// 1s → 2s → 4s → 8s → 16s → 30s 封顶。桌宠是常驻程序，
// 前几次快速重试能盖住「服务启动瞬间崩」，后面拉长避免风扇狂转。
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000];

// 连续失败到第 8 次就停手，把决定权交回给人（设置里手动重连）。
const MAX_RECONNECT_ATTEMPTS = 8;

// 窗口至少要有这么多像素落在屏幕里，才认为「用户还能找到它」。
// 低于这个值宁可回到居中，也不要开在屏幕外。
const MIN_VISIBLE_PX = 120;

/**
 * 第 n 次重连前等多久。
 * @param {number} attempt 从 0 开始的失败计数
 * @returns {number} 毫秒
 */
function reconnectDelay(attempt) {
  const i = Number.isFinite(attempt) && attempt > 0 ? Math.floor(attempt) : 0;
  return RECONNECT_DELAYS_MS[Math.min(i, RECONNECT_DELAYS_MS.length - 1)];
}

/**
 * 是否已经该放弃自动重连。
 * @param {number} attempt
 * @returns {boolean}
 */
function shouldGiveUp(attempt) {
  return Number.isFinite(attempt) && attempt >= MAX_RECONNECT_ATTEMPTS;
}

/**
 * 两个矩形相交的宽 / 高。
 */
function overlap(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return { w: Math.max(0, w), h: Math.max(0, h) };
}

/**
 * 这块矩形是否在任意一块屏幕的工作区里露出足够面积。
 * @param {{x:number,y:number,width:number,height:number}} rect
 * @param {Array<{workArea:{x:number,y:number,width:number,height:number}}>} displays
 * @param {number} [minVisible]
 * @returns {boolean}
 */
function isVisibleOnAny(rect, displays, minVisible = MIN_VISIBLE_PX) {
  if (!rect || !Array.isArray(displays) || !displays.length) return false;
  return displays.some((d) => {
    const wa = d && d.workArea;
    if (!wa) return false;
    const { w, h } = overlap(rect, wa);
    return w >= minVisible && h >= minVisible;
  });
}

/**
 * 决定这次窗口开在哪。
 *
 * 优先用上次保存的位置；但只要出现下面任一情况就退回默认值：
 *   · 尺寸缺失/非法（<=0、NaN）
 *   · 比最小尺寸还小
 *   · 拔掉了那块副屏，坐标已经不在任何屏幕里
 * 否则用户会遇到「窗口开在看不见的地方」。
 *
 * @param {object|null} saved 上次保存的 bounds
 * @param {Array} displays screen.getAllDisplays() 的结果
 * @param {{x:number,y:number,width:number,height:number}} fallback 默认摆放
 * @param {{minWidth?:number,minHeight?:number}} [limits]
 * @returns {{x:number,y:number,width:number,height:number}}
 */
function resolveWindowBounds(saved, displays, fallback, limits = {}) {
  const minWidth = limits.minWidth || 640;
  const minHeight = limits.minHeight || 480;

  if (!saved || typeof saved !== 'object') return { ...fallback };
  const { x, y, width, height } = saved;
  if (![x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return { ...fallback };
  }
  if (width < minWidth || height < minHeight) return { ...fallback };
  if (!isVisibleOnAny({ x, y, width, height }, displays)) return { ...fallback };

  // 屏幕可能变小了（外接屏拔掉、笔记本换了分辨率），宽高卡到最大工作区内
  const host = displays.find((d) => {
    const { w, h } = overlap({ x, y, width, height }, d.workArea);
    return w >= MIN_VISIBLE_PX && h >= MIN_VISIBLE_PX;
  }) || displays[0];
  const maxW = host && host.workArea ? host.workArea.width : width;
  const maxH = host && host.workArea ? host.workArea.height : height;

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(Math.min(width, maxW)),
    height: Math.round(Math.min(height, maxH)),
  };
}

/**
 * 空闲时该切到哪个状态。
 *
 * @param {object} input
 * @param {number} input.hour 0–23.99 的小时数
 * @param {number} input.idleMs 距离上次提交过了多久
 * @param {number} [input.systemIdleMs] 系统级空闲（键鼠无输入）多久
 * @returns {'eat'|'sleep'}
 */
function pickRestState(input) {
  const hour = input && Number.isFinite(input.hour) ? input.hour : 12;
  const idleMs = input && Number.isFinite(input.idleMs) ? input.idleMs : 0;
  const systemIdleMs = input && Number.isFinite(input.systemIdleMs) ? input.systemIdleMs : 0;

  // 人已经离开电脑：不管几点都该睡，而不是对着空椅子吃饭
  if (systemIdleMs >= 5 * 60 * 1000) return 'sleep';

  // 饭点优先
  if ((hour >= 11.5 && hour < 13) || (hour >= 17.5 && hour < 19)) return 'eat';

  // 深夜
  if (hour >= 23 || hour < 7) return 'sleep';

  // 长时间没动就睡
  if (idleMs > 30 * 60 * 1000) return 'sleep';

  return 'eat';
}

module.exports = {
  RECONNECT_DELAYS_MS,
  MAX_RECONNECT_ATTEMPTS,
  MIN_VISIBLE_PX,
  reconnectDelay,
  shouldGiveUp,
  isVisibleOnAny,
  overlap,
  resolveWindowBounds,
  pickRestState,
};
