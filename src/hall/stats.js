// =============================================================================
// Prompt Pet · Hall · 陪伴统计
//
// 「陪伴时长」的口径要写清楚，否则很容易变成挂机时长：
//   · 只有窗口可见、且最近 5 分钟内有提交或真实生成，才累计
//   · 按 60 秒一个 tick 累计实际经过的时间，单次最多记 10 分钟
//   · 对话次数按 submit 事件计（用户回车/点发送）
//   · 最长连续专注 = 一次 work 态从进入到离开的时长，取当天最大值
//
// 数据按本地日期聚合到 userData/hall-stats.json，只保留最近 90 天。
// 纯函数集中在这里，不依赖 electron，方便 node:test 直接测。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const VERSION = 1;
const KEEP_DAYS = 90;
const MAX_SINGLE_ACTIVE_MS = 10 * 60 * 1000;

const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

function blank() {
  return { version: VERSION, days: {} };
}

function dayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayOf(data, key) {
  if (!data.days[key]) {
    data.days[key] = { activeMs: 0, submits: 0, longestFocusMs: 0, poms: 0 };
  }
  return data.days[key];
}

function normalize(raw) {
  const out = blank();
  if (!raw || typeof raw !== 'object' || !raw.days || typeof raw.days !== 'object') {
    return out;
  }

  for (const [key, value] of Object.entries(raw.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    if (!value || typeof value !== 'object') continue;
    out.days[key] = {
      activeMs: Math.max(0, Number(value.activeMs) || 0),
      submits: Math.max(0, Math.floor(Number(value.submits) || 0)),
      longestFocusMs: Math.max(0, Number(value.longestFocusMs) || 0),
      poms: Math.max(0, Math.floor(Number(value.poms) || 0)),
    };
  }
  return out;
}

function load(file) {
  try {
    return normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return blank();
  }
}

function save(file, data) {
  const out = normalize(data);
  const keys = Object.keys(out.days).sort();
  while (keys.length > KEEP_DAYS) delete out.days[keys.shift()];

  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(out, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    // 统计写失败不该影响桌宠本身
  }
  return out;
}

function addActive(data, ms, date = new Date()) {
  const amount = Math.max(0, Math.min(Number(ms) || 0, MAX_SINGLE_ACTIVE_MS));
  if (!amount) return data;
  dayOf(data, dayKey(date)).activeMs += amount;
  return data;
}

function addSubmit(data, date = new Date()) {
  dayOf(data, dayKey(date)).submits += 1;
  return data;
}

function addFocus(data, ms, date = new Date()) {
  const amount = Math.max(0, Number(ms) || 0);
  if (!amount) return data;
  const day = dayOf(data, dayKey(date));
  if (amount > day.longestFocusMs) day.longestFocusMs = amount;
  return data;
}

/** 完成一轮专注（番茄）。和「最长专注」分开记：那个是自然工作时长。 */
function addPomodoro(data, date = new Date()) {
  dayOf(data, dayKey(date)).poms += 1;
  return data;
}

function formatDuration(ms) {
  const min = Math.floor((Number(ms) || 0) / 60000);
  if (min < 1) return '不到 1 分钟';
  if (min < 60) return `${min} 分钟`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`;
}

/** 侧栏小格子用的紧凑写法：42m / 1h42 */
function shortDuration(ms) {
  const min = Math.floor((Number(ms) || 0) / 60000);
  if (min < 1) return '—';
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

function lastDays(data, count, now = new Date()) {
  const out = [];
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(base.getTime() - i * 86400000);
    const key = dayKey(d);
    const day = data.days[key] || { activeMs: 0, submits: 0, longestFocusMs: 0, poms: 0 };
    out.push({
      key,
      label: WEEK_LABELS[d.getDay()],
      activeMs: day.activeMs,
      submits: day.submits,
      poms: day.poms,
      isToday: i === 0,
    });
  }
  return out;
}

function periodWord(hour) {
  if (hour < 6) return '凌晨';
  if (hour < 9) return '早上';
  if (hour < 12) return '上午';
  if (hour < 14) return '中午';
  if (hour < 18) return '下午';
  if (hour < 23) return '晚上';
  return '深夜';
}

function summarize(data, now = new Date()) {
  const today = data.days[dayKey(now)] || { activeMs: 0, submits: 0, longestFocusMs: 0, poms: 0 };
  const week = lastDays(data, 7, now);
  const yesterday = week.length > 1 ? week[week.length - 2].activeMs : 0;

  let text;
  if (!today.activeMs) {
    text = '今天还没开始，慢慢来。';
  } else {
    text = `${periodWord(now.getHours())} ${formatDuration(today.activeMs)}`;
    const delta = today.activeMs - yesterday;
    if (!yesterday) text += '，今天是这周的第一段。';
    else if (Math.abs(delta) < 5 * 60000) text += '，和昨天差不多。';
    else if (delta > 0) text += `，比昨天多 ${formatDuration(delta)}。`;
    else text += `，比昨天少 ${formatDuration(-delta)}。`;
  }

  return {
    today: {
      activeMs: today.activeMs,
      submits: today.submits,
      longestFocusMs: today.longestFocusMs,
      poms: today.poms,
    },
    week,
    text,
  };
}

module.exports = {
  VERSION,
  KEEP_DAYS,
  MAX_SINGLE_ACTIVE_MS,
  blank,
  dayKey,
  normalize,
  load,
  save,
  addActive,
  addSubmit,
  addFocus,
  addPomodoro,
  formatDuration,
  shortDuration,
  lastDays,
  periodWord,
  summarize,
};
