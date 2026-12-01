'use strict';

// =============================================================================
// B 站接入 · 定时醒来（纯函数）
//
// 只做「时间 → 目标时刻 → 现在是否该醒」的计算，不碰文件、网络、Electron。
// 一轮窗口里按 wakes 均匀放几个目标点；到点后 grace 内都还能补触发，
// 电脑睡过头太久就不再补，避免半夜突然冒出来。
// =============================================================================

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_MS = 15 * 60 * 1000;

function parseClock(value) {
  const text = String(value == null ? '' : value).trim();
  if (text === '24:00') return 24 * 60;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function startOfDay(ms) {
  const d = new Date(Number(ms) || 0);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** 把窗口转成从当天 0 点起的分钟区间；跨 24:00 的窗口 end 会大于 1440。 */
function windowRange(win) {
  const start = parseClock(win && win.start);
  let end = parseClock(win && win.end);
  if (start == null || end == null) return null;
  if (end <= start) end += 24 * 60;
  return { start, end };
}

/**
 * 一个窗口在给定日期里的所有目标时刻。
 * wakes=1 放在窗口中点，wakes=2 放在 1/3、2/3，避免刚开窗就打扰。
 * @returns {number[]} 毫秒时间戳
 */
function wakeTargets(win, dayStart) {
  const range = windowRange(win);
  if (!range) return [];
  const wakes = Math.max(1, Math.min(3, Number(win && win.wakes) || 1));
  const span = range.end - range.start;
  const out = [];
  for (let i = 1; i <= wakes; i += 1) {
    const offset = Math.round((span * i) / (wakes + 1));
    out.push(Number(dayStart) + (range.start + offset) * 60 * 1000);
  }
  return out;
}

/**
 * 当前是否有一个该醒的目标。
 * 同时看今天和昨天（跨 24:00 的窗口属于昨天那一天的窗口）。
 * @returns {{key:string, targetAt:number, windowIndex:number}|null}
 */
function dueWake(settings, wakeState, nowMs, graceMs) {
  const now = Number(nowMs) || 0;
  const grace = Math.max(60 * 1000, Number(graceMs) || GRACE_MS);
  const fired = new Set((wakeState && wakeState.fired) || []);
  const windows = (settings && Array.isArray(settings.windows) ? settings.windows : []);
  const today = startOfDay(now);
  const days = [today, today - DAY_MS];
  let best = null;
  for (let dayIndex = 0; dayIndex < days.length; dayIndex += 1) {
    const dayStart = days[dayIndex];
    for (let i = 0; i < windows.length; i += 1) {
      for (const targetAt of wakeTargets(windows[i], dayStart)) {
        if (now < targetAt || now >= targetAt + grace) continue;
        const key = `${targetAt}:${i}`;
        if (fired.has(key)) continue;
        if (!best || targetAt > best.targetAt) best = { key, targetAt, windowIndex: i };
      }
    }
  }
  return best;
}

/** 把已触发的目标写进状态，并清掉两天前的旧键，文件不会无限长。 */
function markFired(wakeState, key, nowMs) {
  const now = Number(nowMs) || 0;
  const cutoff = startOfDay(now) - DAY_MS;
  const fired = Array.isArray(wakeState && wakeState.fired) ? wakeState.fired : [];
  const kept = fired.filter((item) => {
    const ts = Number(String(item).split(':')[0]);
    return Number.isFinite(ts) && ts >= cutoff;
  });
  const unique = Array.from(new Set(kept));
  if (!unique.includes(key)) unique.push(key);
  return { ...(wakeState || {}), fired: unique.slice(-40) };
}

/** 下一个还没到的目标（给菜单/面板显示「今晚什么时候」用，没有就返回 0）。 */
function nextWake(settings, wakeState, nowMs) {
  const now = Number(nowMs) || 0;
  const fired = new Set((wakeState && wakeState.fired) || []);
  const windows = (settings && Array.isArray(settings.windows) ? settings.windows : []);
  const today = startOfDay(now);
  let next = 0;
  for (const dayStart of [today, today + DAY_MS]) {
    for (let i = 0; i < windows.length; i += 1) {
      for (const targetAt of wakeTargets(windows[i], dayStart)) {
        if (targetAt <= now) continue;
        if (fired.has(`${targetAt}:${i}`)) continue;
        if (!next || targetAt < next) next = targetAt;
      }
    }
  }
  return next;
}

module.exports = { DAY_MS, GRACE_MS, parseClock, startOfDay, wakeTargets, dueWake, markFired, nextWake };
