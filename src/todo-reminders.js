// =============================================================================
// Prompt Pet · 待办提醒的「该加哪些、该删哪些」
//
// 纯函数，给主进程用：输入最新待办、上次的提醒映射、当前时间，
// 输出要新增/取消的提醒。这样改期、改文字、改免打扰时段都能重排，
// 而不是「这条 id 已经有提醒了」就跳过（那会把提醒留在旧时间）。
// =============================================================================

'use strict';

const MAX_TEXT = 60;

/**
 * 旧映射里可能是裸的 reminderId 字符串（第一版格式），统一成对象。
 * @returns {{rid:string, due:number, at:number, text:string}|null}
 */
function normalizeEntry(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') return { rid: raw, due: 0, at: 0, text: '' };
  if (typeof raw !== 'object') return null;
  const rid = String(raw.rid || '');
  if (!rid) return null;
  return {
    rid: rid,
    due: Number(raw.due) || 0,
    at: Number(raw.at) || 0,
    text: typeof raw.text === 'string' ? raw.text : '',
  };
}

function cleanText(value) {
  return String(value == null ? '' : value).slice(0, MAX_TEXT);
}

/**
 * @param {Array} items 最新待办（含 id/text/dueAt/completed）
 * @param {Object} map 上次的映射：id -> entry
 * @param {number} now 当前毫秒
 * @param {(due:number, item:Object)=>number} atOf 把截止时间换成实际提醒时间（免打扰顺延）
 * @returns {{add:Array<{id:string,text:string,at:number,due:number}>, cancel:string[], next:Object}}
 */
function plan(items, map, now, atOf) {
  const add = [];
  const cancel = [];
  const next = {};
  const src = map && typeof map === 'object' ? map : {};
  const seen = new Set();

  (Array.isArray(items) ? items : []).forEach((it) => {
    if (!it || it.id == null) return;
    const id = String(it.id);
    seen.add(id);
    const due = Number(it.dueAt) || 0;
    const prev = normalizeEntry(src[id]);

    if (it.completed || !due || due <= now) {
      if (prev) cancel.push(prev.rid);
      return;
    }

    const text = cleanText(it.text);
    const at = typeof atOf === 'function' ? Number(atOf(due, it)) || due : due;

    // 时间、文案、实际触发点都没变才复用；任何一项变了都重排
    if (prev && prev.due === due && prev.at === at && prev.text === text) {
      next[id] = prev;
      return;
    }
    if (prev) cancel.push(prev.rid);
    add.push({ id: id, text: text, at: at, due: due });
    next[id] = { rid: '', due: due, at: at, text: text };
  });

  // 已经不在列表里的提醒也要收掉
  Object.keys(src).forEach((id) => {
    if (next[id] || seen.has(id)) return;
    const prev = normalizeEntry(src[id]);
    if (prev) cancel.push(prev.rid);
  });

  return { add: add, cancel: cancel, next: next };
}

module.exports = { plan: plan, normalizeEntry: normalizeEntry, MAX_TEXT: MAX_TEXT };
