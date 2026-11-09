// =============================================================================
// Prompt Pet · Hall · 行级 diff
//
// 人格编辑器保存前要让人看清「AGENTS.md 里那一段会变成什么样」。
// 只是行级对比，不需要 Myers；LCS 足够，行数有上限防止大文件卡住 UI。
// =============================================================================

'use strict';

const MAX_LINES = 600;

function splitLines(text) {
  const normalized = String(text || '').replace(/\r\n?/g, '\n');
  if (!normalized) return [];
  const lines = normalized.split('\n');
  // 末尾换行不算一行空内容，否则每次都会多一个「删一行」
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function lcsMatrix(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = new Array(m + 1);
  for (let i = 0; i <= m; i += 1) dp[i] = new Uint16Array(n + 1);

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  return dp;
}

/**
 * 对比两段文本，返回 [{ type: 'same' | 'add' | 'del', text }]。
 * 超过 MAX_LINES 时退化为「整体删除 + 整体新增」，避免把界面拖死。
 */
function lines(before, after) {
  const a = splitLines(before);
  const b = splitLines(after);

  if (a.length > MAX_LINES || b.length > MAX_LINES) {
    return [
      ...a.map((text) => ({ type: 'del', text })),
      ...b.map((text) => ({ type: 'add', text })),
    ];
  }

  const dp = lcsMatrix(a, b);
  const out = [];
  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', text: a[i] });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < a.length) {
    out.push({ type: 'del', text: a[i] });
    i += 1;
  }
  while (j < b.length) {
    out.push({ type: 'add', text: b[j] });
    j += 1;
  }
  return out;
}

function stats(rows) {
  let added = 0;
  let removed = 0;
  for (const row of rows) {
    if (row.type === 'add') added += 1;
    if (row.type === 'del') removed += 1;
  }
  return { added, removed, same: rows.length - added - removed };
}

module.exports = { MAX_LINES, splitLines, lines, stats };
