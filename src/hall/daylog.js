// =============================================================================
// Prompt Pet · Hall · 今天在工作台干了什么
//
// 每日小结里要多一栏「工作台」：今天动过哪些会话、落在哪些工作区。
// 数据来源和 usage.js 是同一份（DSH 的会话缓存），这里只做两件事：
//   1. 把「最后一次提问时间落在今天」的会话筛出来；
//   2. 按 cwd 归到工作区，顺带把标题换成人类认得的名字。
//
// 三个约定：
//   · 归日口径 = 会话最后一次提问时间，不是逐条消息归日（和 usage 一致，
//     否则一个跨天的长会话会被今天和昨天各算一次）；
//   · 读不到缓存就是「今天没开工作台」，不是错误 —— 用户可能确实没用；
//   · 不读会话正文。标题只取缓存里的 title，没有就退回「未命名会话」，
//     绝不去猜用户在聊什么。
//
// 纯函数，不依赖 electron：node:test 直接 require 就能测。
// =============================================================================

'use strict';

const path = require('node:path');

/** 明细最多列几条。小结是一张贴在气泡里的纸，不是工作台看板 */
const MAX_ROWS = 4;

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

/** 本地日期键：2026-11-10 */
function dayKey(date) {
  const d = date instanceof Date ? date : new Date(Number(date) || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/** 22:45。只给明细用，所以不处理「昨天 / 前天」—— 这里只会有今天 */
function clockText(ts) {
  const d = new Date(Number(ts) || 0);
  if (Number.isNaN(d.getTime()) || !ts) return '';
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/**
 * cwd → 工作区显示名。
 * 优先用 DSH 自己记的 title（用户改过名就以那个为准），
 * 其次才是目录名 —— 直接显示 /Users/xxx/Desktop/桌宠 会撑爆一行。
 */
function projectName(cwd, workspaces) {
  const dir = String(cwd || '').trim();
  if (!dir) return '未知工作区';
  const list = Array.isArray(workspaces) ? workspaces : [];
  for (const w of list) {
    if (w && String(w.path || '') === dir && String(w.title || '').trim()) {
      return String(w.title).trim();
    }
  }
  return path.basename(dir) || dir;
}

/**
 * @param {Array} sessions  usage.readSessions() 的结果（title / cwd / lastPromptAt）
 * @param {Date}  now
 * @param {Array} workspaces workspaces.readTable() 的结果（path / title），可缺省
 * @returns {{
 *   today: string, count: number, projectCount: number,
 *   projects: Array<{path: string, title: string, count: number, lastAt: number}>,
 *   rows: Array<{id: string, title: string, project: string, at: number, time: string, named: boolean}>,
 *   more: number
 * }}
 */
function fromSessions(sessions, now = new Date(), workspaces = []) {
  const today = dayKey(now);
  const list = (Array.isArray(sessions) ? sessions : [])
    .map((s) => ({
      id: String((s && s.id) || ''),
      title: String((s && s.title) || '').trim(),
      cwd: String((s && s.cwd) || '').trim(),
      at: Number(s && s.lastPromptAt) || Number(s && s.createdAt) || 0,
    }))
    .filter((s) => s.at > 0 && dayKey(new Date(s.at)) === today)
    // 空会话（没跑过一轮）不算「今天动过」：DSH 会为每次打开都建一个缓存，
    // 全算进来的话小结上会出现 40 个「未命名会话」。
    .filter((s) => !('turns' in s) || Number(s.turns) > 0)
    .sort((a, b) => b.at - a.at);

  const projects = new Map();
  for (const s of list) {
    const key = s.cwd || '';
    const entry = projects.get(key) || {
      path: key,
      title: projectName(key, workspaces),
      count: 0,
      lastAt: 0,
    };
    entry.count += 1;
    if (s.at > entry.lastAt) entry.lastAt = s.at;
    projects.set(key, entry);
  }

  // 明细挑法：
  //   · 有标题的会话优先（那是用户认得出的那一条）；
  //   · 同一个工作区里最多挑一条「未命名会话」做代表 ——
  //     41 条「线代 · 会话」列四行，看起来就是坏了。
  const picked = [];
  const unnamedSeen = new Set();
  for (const s of list) {
    if (picked.length >= MAX_ROWS) break;
    const named = Boolean(s.title) && s.title !== '未命名会话';
    if (!named) {
      if (unnamedSeen.has(s.cwd)) continue;
      unnamedSeen.add(s.cwd);
    }
    picked.push({
      id: s.id,
      title: named ? s.title : '未命名会话',
      project: projectName(s.cwd, workspaces),
      at: s.at,
      time: clockText(s.at),
      named: named,
    });
  }
  const rows = picked;

  return {
    today: today,
    count: list.length,
    projectCount: projects.size,
    projects: [...projects.values()].sort((a, b) => b.lastAt - a.lastAt),
    rows: rows,
    more: Math.max(0, list.length - rows.length),
  };
}

module.exports = {
  MAX_ROWS,
  dayKey,
  clockText,
  projectName,
  fromSessions,
};
