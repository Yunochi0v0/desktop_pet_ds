// =============================================================================
// Prompt Pet · 工作区列表
//
// DSH 把用户加过的文件夹记在 ~/.dsh/storages/workspace.json 里：
//
//   { "tables": { "workspaces": { "<id>": { "path": "...", "title": "..." } } } }
//
// 人格只能落在一个目录，把这份列表读出来是为了让人看清「写的是哪一个」，
// 以及机器上还有哪些别的。解析单独放这里，不依赖 electron，方便单测。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * 从已解析的 workspace.json 内容里取出工作区。
 * 结构不认识就返回空数组——窗口宁可少显示，也不要因为版本变化崩掉。
 */
function parseTable(raw) {
  const table = raw && raw.tables && raw.tables.workspaces;
  if (!table || typeof table !== 'object') return [];

  return Object.keys(table)
    .map((id) => {
      const item = table[id];
      if (!item || typeof item !== 'object') return null;
      const p = typeof item.path === 'string' ? item.path.trim() : '';
      if (!p) return null;
      const title = typeof item.title === 'string' && item.title.trim()
        ? item.title.trim()
        : (path.basename(p) || p);
      return { id, path: p, title };
    })
    .filter(Boolean);
}

function readTable(file) {
  try {
    return parseTable(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return [];
  }
}

/**
 * 读取工作区并标注目录是否还在。按标题排序，列表稳定。
 */
function list(file) {
  return readTable(file)
    .map((w) => ({ ...w, exists: fs.existsSync(w.path) }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

module.exports = { parseTable, readTable, list };
