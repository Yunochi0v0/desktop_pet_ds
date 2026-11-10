// =============================================================================
// Prompt Pet · Hall · 通知中心
//
// 答完、休息、连接异常、记忆写入，都往这里记一条。
// 与「答完提醒」共用同一套事件：提醒负责打扰，这里负责留底。
//
// 勿扰（DND）只影响「要不要弹系统通知」，历史照样记——这样第二天还能补看。
// 存储按本地时间保留 7 天、最多 120 条，纯函数方便单测。
// =============================================================================

'use strict';

const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 120;

const KINDS = {
  done: '答完',
  break: '休息',
  error: '连接异常',
  memory: '记忆',
  focus: '专注',
  hook: '脚本',
};

function blank() {
  return { version: 1, items: [] };
}

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 240);
}

function normalize(raw) {
  const out = blank();
  if (!raw || !Array.isArray(raw.items)) return out;

  out.items = raw.items
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const ts = Number(item.ts);
      if (!Number.isFinite(ts) || ts <= 0) return null;
      const kind = KINDS[item.kind] ? item.kind : 'done';
      const text = cleanText(item.text);
      if (!text) return null;
      return {
        id: String(item.id || `${ts}-${idx}`),
        kind,
        text,
        ts,
        read: Boolean(item.read),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, MAX_ITEMS);

  return out;
}

function prune(data, now = Date.now()) {
  const cutoff = now - KEEP_MS;
  return { ...data, items: data.items.filter((i) => i.ts >= cutoff).slice(0, MAX_ITEMS) };
}

function add(data, { kind, text, id, ts, read } = {}, now = Date.now()) {
  const next = normalize(data);
  const item = {
    id: String(id || `${now}-${Math.random().toString(36).slice(2, 8)}`),
    kind: KINDS[kind] ? kind : 'done',
    text: cleanText(text),
    ts: Number(ts) || now,
    read: Boolean(read),
  };
  if (!item.text) return { data: next, item: null };
  next.items.unshift(item);
  return { data: prune(next, now), item };
}

function unreadCount(data) {
  return normalize(data).items.filter((i) => !i.read).length;
}

function markAllRead(data) {
  const next = normalize(data);
  next.items = next.items.map((i) => ({ ...i, read: true }));
  return next;
}

/** "23:30" → 1410；非法返回 null */
function parseMinute(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * 勿扰判定。支持跨午夜（23:30 → 08:00）与整段关闭。
 * 起止相同视为「全天」。
 */
function isDnd(now, dnd) {
  if (!dnd || !dnd.on) return false;
  const start = parseMinute(dnd.start);
  const end = parseMinute(dnd.end);
  if (start === null || end === null) return false;

  const d = now instanceof Date ? now : new Date(now);
  const cur = d.getHours() * 60 + d.getMinutes();
  if (start === end) return true;
  if (start < end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

function formatAgo(ts, now = Date.now()) {
  const diff = Math.max(0, now - Number(ts || 0));
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  return `${Math.floor(hour / 24)} 天前`;
}

module.exports = {
  KEEP_MS,
  MAX_ITEMS,
  KINDS,
  blank,
  normalize,
  prune,
  add,
  unreadCount,
  markAllRead,
  parseMinute,
  isDnd,
  formatAgo,
};
