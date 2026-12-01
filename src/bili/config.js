'use strict';

// =============================================================================
// B 站接入 · 配置与纯规则
//
// 这一层不碰 Electron、不碰磁盘，单测直接 require。
// 桌宠设置页、桥接层、面板都从这里取默认值，避免三处各写一份阈值。
// =============================================================================

const MODEL_IDS = Object.freeze(['ds', 'kimi', 'glm']);

/** 没有自定义名字时的兜底；对外永远不出现 ds/kimi/glm 内部 id。 */
const FALLBACK_NAMES = Object.freeze({ ds: '大肥鱼', kimi: 'Kimi', glm: '嘎拉嘛' });

/** 桥接层硬上限：用户可以在设置里调小，但写再大也按这个收。 */
const HARD_CAPS = Object.freeze({ videos: 20, comments: 10, dynamics: 5 });

const DEFAULT_INTERESTS = Object.freeze([
  '明日方舟',
  '独立游戏',
  '动画',
  '编程',
  '桌宠',
]);

const DEFAULTS = Object.freeze({
  version: 1,
  enabled: false,
  windows: [{ start: '20:00', end: '24:00', wakes: 1 }],
  skipChance: 0.3,
  minGapMin: 10,
  sessionMinutes: 30,
  askBeforeWatch: true,
  daily: { videos: 5, comments: 3, dynamics: 1 },
  writeGapMinutes: 30,
  writeBlockedUntil: 0,
  duplicateHours: 24,
  shareEnabled: true,
  ownerTitle: '',
  selfClaim: '我',
  interests: [...DEFAULT_INTERESTS],
  characters: {
    ds: { name: '' },
    kimi: { name: '' },
    glm: { name: '' },
  },
  autoWrite: { mode: 'auto', comment: true, dynamic: true },
});

const WINDOW_RE = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;

function asInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function asNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeClock(value, fallback) {
  const text = String(value == null ? '' : value).trim();
  if (text === '24:00') return '24:00';
  if (!WINDOW_RE.test(text)) return fallback;
  const [h, m] = text.split(':');
  return `${h.padStart(2, '0')}:${m}`;
}

function normalizeWindow(raw, index) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    start: normalizeClock(src.start, index === 0 ? '20:00' : '12:00'),
    end: normalizeClock(src.end, index === 0 ? '24:00' : '13:00'),
    wakes: asInt(src.wakes, 1, 1, 3),
  };
}

function normalizeName(value) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function normalizeInterests(raw) {
  const list = Array.isArray(raw) ? raw : DEFAULT_INTERESTS;
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const text = String(item == null ? '' : item)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 20);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= 12) break;
  }
  return out.length ? out : [...DEFAULT_INTERESTS];
}

function normalizeCharacters(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const id of MODEL_IDS) out[id] = { name: '' };
  for (const [id, value] of Object.entries(src)) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) continue;
    const entry = value && typeof value === 'object' ? value : {};
    out[id] = { name: normalizeName(entry.name) };
  }
  return out;
}

function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const daily = src.daily && typeof src.daily === 'object' ? src.daily : {};
  const autoWrite = src.autoWrite && typeof src.autoWrite === 'object' ? src.autoWrite : {};

  const windows = Array.isArray(src.windows) && src.windows.length
    ? src.windows.slice(0, 4).map(normalizeWindow)
    : DEFAULTS.windows.map((w, i) => ({ ...w, ...normalizeWindow(w, i) }));

  return {
    version: 1,
    enabled: src.enabled === true,
    windows,
    skipChance: asNumber(src.skipChance, DEFAULTS.skipChance, 0, 1),
    minGapMin: asInt(src.minGapMin, DEFAULTS.minGapMin, 0, 720),
    sessionMinutes: asInt(src.sessionMinutes, DEFAULTS.sessionMinutes, 5, 180),
    askBeforeWatch: src.askBeforeWatch !== false,
    daily: {
      videos: asInt(daily.videos, DEFAULTS.daily.videos, 0, HARD_CAPS.videos),
      comments: asInt(daily.comments, DEFAULTS.daily.comments, 0, HARD_CAPS.comments),
      dynamics: asInt(daily.dynamics, DEFAULTS.daily.dynamics, 0, HARD_CAPS.dynamics),
    },
    writeGapMinutes: asInt(src.writeGapMinutes, DEFAULTS.writeGapMinutes, 0, 720),
    writeBlockedUntil: asInt(src.writeBlockedUntil, DEFAULTS.writeBlockedUntil, 0, Number.MAX_SAFE_INTEGER),
    duplicateHours: asInt(src.duplicateHours, DEFAULTS.duplicateHours, 0, 168),
    shareEnabled: src.shareEnabled !== false,
    ownerTitle: String(src.ownerTitle == null ? '' : src.ownerTitle).replace(/\s+/g, ' ').trim().slice(0, 24),
    selfClaim: String(src.selfClaim == null ? '' : src.selfClaim).replace(/\s+/g, ' ').trim().slice(0, 12) || '我',
    interests: normalizeInterests(src.interests),
    characters: normalizeCharacters(src.characters),
    autoWrite: {
      mode: autoWrite.mode === 'ask' ? 'ask' : 'auto',
      comment: autoWrite.comment !== false,
      dynamic: autoWrite.dynamic !== false,
    },
  };
}

/**
 * 对外显示的角色名。
 * 优先级：设置里自己填的 → 内置兜底。绝不返回 ds/kimi/glm 这种内部 id。
 * 从第十版计划起，不再读插件 persona；名字完全归桌宠自己。
 */
function characterName(settings, modelId, fallback) {
  const normalized = normalizeSettings(settings);
  const own = normalized.characters[modelId] && normalized.characters[modelId].name;
  if (own) return own;
  return FALLBACK_NAMES[modelId] || (fallback && String(fallback).trim()) || '她';
}

function todayKey(ms) {
  const date = new Date(Number(ms) || Date.now());
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function emptyHistory() {
  return {
    counts: { day: '', videos: 0, comments: 0, dynamics: 0 },
    videos: [],
    comments: [],
    dynamics: [],
  };
}

/** 把跨天的计数清零，返回一份新对象（不原地改传入值）。 */
function ensureToday(history, nowMs) {
  const base = history && typeof history === 'object' ? history : {};
  const day = todayKey(nowMs);
  const counts = base.counts && typeof base.counts === 'object' ? base.counts : {};
  const out = {
    counts: {
      day,
      videos: counts.day === day ? asInt(counts.videos, 0, 0, 999) : 0,
      comments: counts.day === day ? asInt(counts.comments, 0, 0, 999) : 0,
      dynamics: counts.day === day ? asInt(counts.dynamics, 0, 0, 999) : 0,
    },
    videos: Array.isArray(base.videos) ? base.videos.slice(-200) : [],
    comments: Array.isArray(base.comments) ? base.comments.slice(-200) : [],
    dynamics: Array.isArray(base.dynamics) ? base.dynamics.slice(-200) : [],
  };
  return out;
}

/** 今日还能用多少；daily 是用户设置，硬上限已包含在 normalize 里。 */
function remainingToday(history, daily, nowMs) {
  const h = ensureToday(history, nowMs);
  return {
    videos: Math.max(0, daily.videos - h.counts.videos),
    comments: Math.max(0, daily.comments - h.counts.comments),
    dynamics: Math.max(0, daily.dynamics - h.counts.dynamics),
  };
}

module.exports = {
  MODEL_IDS,
  FALLBACK_NAMES,
  HARD_CAPS,
  DEFAULTS,
  DEFAULT_INTERESTS,
  normalizeSettings,
  normalizeInterests,
  normalizeName,
  normalizeClock,
  characterName,
  todayKey,
  emptyHistory,
  ensureToday,
  remainingToday,
  asInt,
  asNumber,
};
