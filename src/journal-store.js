// =============================================================================
// Prompt Pet · 日记落盘
//
// 一天一个 md（日记/2026-11-29.md）。只有一块是她自动写的，夹在
// <!-- pet:auto:start --> 与 <!-- pet:auto:end --> 之间；块外的内容
// （用户自己补的话、别处追加的批注）一律原样保留。
//
// 保留策略见 PLAN_TODO_MEMORY §5：
//   · 日记 14 天后挪进 归档/日记/，不直接删
//   · 归档里的日记再过 30 天真删
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { planPaths, ensureDirs } = require('./plan-store');

const JOURNAL_KEEP_DAYS = 14;
const ARCHIVE_KEEP_DAYS = 30;
const AUTO_START = '<!-- pet:auto:start -->';
const AUTO_END = '<!-- pet:auto:end -->';
const DAY_FILE_RE = /^(\d{4})-(\d{2})-(\d{2})\.md$/;

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function dayFromTs(ts) {
  const d = new Date(Number(ts) || Date.now());
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function dayNumber(name) {
  const m = DAY_FILE_RE.exec(name);
  if (!m) return 0;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}

function journalDir(root) {
  return planPaths(root || undefined).journal;
}

function archiveDir(root) {
  const dir = path.join(planPaths(root || undefined).archive, '日记');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** 小结对象 → 自动块正文（不含标记） */
function renderBlock(summary) {
  const lines = [];
  const weekday = summary && summary.weekday ? ' ' + summary.weekday : '';
  lines.push('### ' + (summary && summary.date ? summary.date : dayFromTs(Date.now())) + weekday);
  const rows = summary && Array.isArray(summary.rows) ? summary.rows : [];
  for (const row of rows) {
    if (!row || !row.label) continue;
    const value = String(row.value == null ? '' : row.value).replace(/\s+/g, ' ').trim();
    if (!value) continue;
    lines.push('- ' + String(row.label).slice(0, 20) + '：' + value.slice(0, 120));
  }
  if (lines.length === 1) lines.push('- （今天没什么可记的）');
  return lines.join('\n');
}

/**
 * 把自动块写进已有正文：有旧块就替换，没有就追加到末尾。
 * 块外一个字节都不动。
 */
function upsertBlock(text, block) {
  const start = text.indexOf(AUTO_START);
  const end = text.indexOf(AUTO_END);
  if (start >= 0 && end > start) {
    return text.slice(0, start) + AUTO_START + '\n' + block + '\n' + AUTO_END + text.slice(end + AUTO_END.length);
  }
  const trimmed = text.replace(/\s+$/, '');
  return (trimmed ? trimmed + '\n\n' : '') + AUTO_START + '\n' + block + '\n' + AUTO_END + '\n';
}

/**
 * 写今天（或指定日期）的日记。
 * @returns {{ok:boolean, file?:string, day?:string}}
 */
function writeDaily(summary, options) {
  const opts = options || {};
  const root = opts.root || undefined;
  const paths = ensureDirs(root);
  const day = (summary && /^\d{4}-\d{2}-\d{2}$/.test(summary.date || '') ? summary.date : '') || dayFromTs(opts.now);
  const file = path.join(paths.journal, day + '.md');
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    text = '# ' + day + '\n';
  }
  const next = upsertBlock(text, renderBlock(summary));
  if (next === text) return { ok: true, file: file, day: day };
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, next, 'utf8');
  fs.renameSync(tmp, file);
  return { ok: true, file: file, day: day };
}

/**
 * 14 天前的日记挪进归档；归档里 30 天前的真删。
 * @returns {{moved:number, removed:number}}
 */
function cleanup(root, now) {
  const paths = ensureDirs(root || undefined);
  const cutoff = (Number(now) || Date.now()) - JOURNAL_KEEP_DAYS * 24 * 60 * 60 * 1000;
  const archiveCut = (Number(now) || Date.now()) - ARCHIVE_KEEP_DAYS * 24 * 60 * 60 * 1000;
  let moved = 0;
  let removed = 0;

  for (const name of fs.readdirSync(paths.journal)) {
    if (!DAY_FILE_RE.test(name)) continue;
    if (dayNumber(name) > cutoff) continue;
    try {
      fs.renameSync(path.join(paths.journal, name), path.join(archiveDir(root), name));
      moved += 1;
    } catch (err) {
      /* 单个文件失败不影响其它文件 */
    }
  }

  for (const name of fs.readdirSync(archiveDir(root))) {
    if (!DAY_FILE_RE.test(name)) continue;
    if (dayNumber(name) > archiveCut) continue;
    try {
      fs.unlinkSync(path.join(archiveDir(root), name));
      removed += 1;
    } catch (err) {
      /* 忽略 */
    }
  }
  return { moved: moved, removed: removed };
}

module.exports = {
  JOURNAL_KEEP_DAYS,
  ARCHIVE_KEEP_DAYS,
  AUTO_START,
  AUTO_END,
  journalDir,
  dayFromTs,
  renderBlock,
  upsertBlock,
  writeDaily,
  cleanup,
};
