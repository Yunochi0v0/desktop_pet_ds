// =============================================================================
// Prompt Pet · Hall · 本地用量
//
// 数据来源只有一处：DSH 自己的会话缓存
//
//   ~/.dsh/storages/session_projcache/sessions/session-<id>.json
//
// 每份是记录快照（record.rows），我们只取稳定、语义明确的几个字段：
//   identity.createdAt / cwd          建会话的时间与目录
//   rows.title.val                    标题
//   rows.sessionListMetadata.val      最后一次提问时间（lastPromptAt）
//   rows.tokenUsage.val.totals        输入 / 输出 / 缓存读写 token
//   rows.sessionStats.val             turns / steps / llmMs
//   rows.modelSelection.val.lastUsed  provider / model
//
// 三件不做的事：
//   1. 不读会话正文（`session.v4.jsonl.zstd`），那是聊天内容；
//   2. 不编价格。DSH 缓存里没有单价，费用一栏宁可空着；
//   3. 不假装全量。缓存可能被清理，界面要写清「只统计还能读到记录的会话」。
//
// 口径：按「会话最后一次活跃时间」归日，不是逐条消息归日。
// 一个会话跨天只算在最后活跃那天，所以数字一定比 DSH 内部小，界面上要说明。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function totalTokens(tokens) {
  if (!tokens) return 0;
  return num(tokens.input) + num(tokens.output) + num(tokens.cacheRead) + num(tokens.cacheWrite);
}

function shortId(id) {
  const s = String(id || '');
  return s.length > 18 ? `${s.slice(0, 8)}…${s.slice(-4)}` : s;
}

/**
 * 读一份会话缓存。结构不认识就返回 null，绝不抛。
 */
function loadSession(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const record = raw && raw.record;
    if (!record || typeof record !== 'object') return null;

    const rows = record.rows && typeof record.rows === 'object' ? record.rows : {};
    const val = (key) => (rows[key] && rows[key].val !== undefined ? rows[key].val : null);

    const identity = record.identity && typeof record.identity === 'object' ? record.identity : {};
    const usage = val('tokenUsage') || {};
    const tokens = usage.totals && typeof usage.totals === 'object' ? usage.totals : {};
    const stats = val('sessionStats') || {};
    const model = val('modelSelection') || {};
    const lastUsed = model.lastUsed && typeof model.lastUsed === 'object' ? model.lastUsed : {};
    const meta = val('sessionListMetadata') || {};

    const createdAt = num(identity.createdAt);
    const lastPromptAt = num(meta.lastPromptAt) || createdAt;
    if (!createdAt && !lastPromptAt) return null;

    const title = typeof val('title') === 'string' && val('title').trim()
      ? String(val('title')).trim().slice(0, 120)
      : '未命名会话';

    return {
      id: path.basename(file).replace(/\.json$/, ''),
      title,
      cwd: typeof identity.cwd === 'string' ? identity.cwd : '',
      createdAt,
      lastPromptAt,
      tokens: {
        input: num(tokens.uncachedInputTokens),
        output: num(tokens.outputTokens),
        cacheRead: num(tokens.cacheReadTokens),
        cacheWrite: num(tokens.cacheWriteTokens),
      },
      turns: num(stats.turns),
      steps: num(stats.steps),
      llmMs: num(stats.llmMs),
      decodeTokens: num(stats.decodeTokens),
      model: typeof lastUsed.model === 'string' ? lastUsed.model : '',
      provider: typeof lastUsed.provider === 'string' ? lastUsed.provider : '',
    };
  } catch {
    return null;
  }
}

function readSessions(dir) {
  try {
    return fs.readdirSync(dir)
      .filter((name) => name.startsWith('session-') && name.endsWith('.json'))
      .map((name) => loadSession(path.join(dir, name)))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function modelKey(session) {
  if (!session.model) return '未知模型';
  return session.model;
}

/**
 * @param {Array} sessions readSessions() 的结果
 * @param {Date}  now
 */
function summarize(sessions, now = new Date()) {
  const list = Array.isArray(sessions) ? sessions : [];
  const todayKey = dayKey(now);

  const totals = {
    sessions: list.length,
    turns: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    llmMs: 0,
    lastActiveAt: 0,
  };

  const models = new Map();
  const byDay = new Map();

  for (const s of list) {
    totals.turns += num(s.turns);
    totals.llmMs += num(s.llmMs);
    totals.tokens.input += num(s.tokens.input);
    totals.tokens.output += num(s.tokens.output);
    totals.tokens.cacheRead += num(s.tokens.cacheRead);
    totals.tokens.cacheWrite += num(s.tokens.cacheWrite);
    if (num(s.lastPromptAt) > totals.lastActiveAt) totals.lastActiveAt = num(s.lastPromptAt);

    const key = modelKey(s);
    const entry = models.get(key) || { model: key, provider: s.provider || '', sessions: 0, turns: 0, tokens: 0 };
    entry.sessions += 1;
    entry.turns += num(s.turns);
    entry.tokens += totalTokens(s.tokens);
    models.set(key, entry);

    const dk = dayKey(new Date(num(s.lastPromptAt) || num(s.createdAt)));
    if (dk) {
      const day = byDay.get(dk) || { tokens: 0, turns: 0, sessions: 0 };
      day.tokens += totalTokens(s.tokens);
      day.turns += num(s.turns);
      day.sessions += 1;
      byDay.set(dk, day);
    }
  }
  totals.tokens.total = totalTokens(totals.tokens);

  const week = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = dayKey(d);
    const day = byDay.get(key) || { tokens: 0, turns: 0, sessions: 0 };
    week.push({
      key,
      label: WEEK_LABELS[d.getDay()],
      tokens: day.tokens,
      turns: day.turns,
      sessions: day.sessions,
      isToday: key === todayKey,
    });
  }

  const today = byDay.get(todayKey) || { tokens: 0, turns: 0, sessions: 0 };

  const modelList = [...models.values()]
    .sort((a, b) => b.tokens - a.tokens || b.sessions - a.sessions)
    .slice(0, 6);

  const recent = [...list]
    .sort((a, b) => num(b.lastPromptAt) - num(a.lastPromptAt))
    .slice(0, 8)
    .map((s) => ({
      id: s.id,
      shortId: shortId(s.id),
      title: s.title,
      cwd: s.cwd,
      lastPromptAt: num(s.lastPromptAt),
      tokens: totalTokens(s.tokens),
      turns: num(s.turns),
      model: s.model,
    }));

  return {
    ok: true,
    totals,
    today,
    week,
    models: modelList,
    recent,
    scannedAt: now.getTime(),
    note: list.length
      ? '只统计本机还能读到缓存的会话，按最后一次活跃时间归日；DSH 缓存里没有单价，所以只报 token，不估费用。'
      : '还没读到 DSH 会话缓存，聊几轮再来看。',
  };
}

function load(dir, now = new Date()) {
  return summarize(readSessions(dir), now);
}

module.exports = {
  WEEK_LABELS,
  dayKey,
  totalTokens,
  shortId,
  loadSession,
  readSessions,
  summarize,
  load,
};
