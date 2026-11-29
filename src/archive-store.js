// =============================================================================
// Prompt Pet · 月度归档
//
// 月初（或当月第一次打开）把上个月的周文件压成一份 `计划/YYYY-MM.md`：
//   · 只留统计：每周完成/总数/完成率 + 一句结论，不搬任务正文；
//   · 周文件随后移进 `归档/计划/YYYY-MM/`，原目录只留本月；
//   · 归档满一年后由 cleanup 真删（PLAN_TODO_MEMORY §5）。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const store = require('./plan-store');

const WEEK_FILE_RE = /^(\d{4}-W\d{2})\.md$/;
const KEEP_DAYS = 365;

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function monthKeyOf(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1);
}

/** 扫描 计划/ 下的周文件，按周起始月份分组 */
function weeklyFiles(root) {
  const dir = path.join(root, '计划');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    return [];
  }
  const out = [];
  names.forEach((name) => {
    const m = WEEK_FILE_RE.exec(name);
    if (!m) return;
    const start = store.weekStart(m[1]);
    if (!start) return;
    out.push({ key: m[1], file: path.join(dir, name), start: start, month: monthKeyOf(start) });
  });
  return out.sort((a, b) => a.start - b.start);
}

function buildMonthReport(month, weeks) {
  const rows = weeks.map((w) => {
    const total = w.total || 0;
    const done = w.done || 0;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return '| ' + w.key.replace(/^\d{4}-/, '') + ' | ' + done + ' | ' + total + ' | ' + pct + '% |';
  });
  const done = weeks.reduce((n, w) => n + (w.done || 0), 0);
  const total = weeks.reduce((n, w) => n + (w.total || 0), 0);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const lines = [
    '# ' + month + ' 月报',
    '<!-- pet:month v1 -->',
    '',
    '| 周 | 完成 | 总数 | 完成率 |',
    '| --- | --- | --- | --- |',
  ].concat(rows).concat([
    '',
    '- 这个月 ' + weeks.length + ' 周，完成 ' + done + '/' + total + '（' + pct + '%）。',
    '- 周文件已归档，任务正文不在月报里。',
    '',
  ]);
  return lines.join('\n');
}

/**
 * 归档上个月的周文件。返回 {ok, month, weeks, file} 或 {ok:false, code}。
 */
function maybeArchive(options) {
  const opts = options || {};
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const root = opts.root || store.planRoot();
  const today = new Date(now);
  const prevMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const month = monthKeyOf(prevMonthDate);

  // 当前周可能跨月（例如 12-01 时本周从 11-30 开始），它不是「上个月的历史」，
  // 不能跟着上个月一起归档，否则当前周文件会凭空消失。
  const currentWeek = store.isoWeekKey(now);
  const weeks = weeklyFiles(root).filter((w) => w.month === month && w.key !== currentWeek);
  if (!weeks.length) return { ok: false, code: 'empty' };

  const monthFile = path.join(root, '计划', month + '.md');
  const weeksWithStats = weeks.map((w) => {
    const plan = store.readPlan(w.file);
    const items = plan.missing ? [] : plan.items;
    return {
      key: w.key,
      file: w.file,
      total: items.length,
      done: items.filter((it) => it.done).length,
    };
  });

  if (!fs.existsSync(monthFile)) {
    try {
      fs.mkdirSync(path.dirname(monthFile), { recursive: true });
      const tmp = monthFile + '.tmp';
      fs.writeFileSync(tmp, buildMonthReport(month, weeksWithStats), 'utf8');
      fs.renameSync(tmp, monthFile);
    } catch (err) {
      return { ok: false, code: 'io' };
    }
  }

  // 移进 归档/计划/YYYY-MM/：先复制再删，失败不会丢原文件
  const archiveDir = path.join(root, '归档', '计划', month);
  let moved = 0;
  try {
    fs.mkdirSync(archiveDir, { recursive: true });
    weeksWithStats.forEach((w) => {
      const target = path.join(archiveDir, path.basename(w.file));
      if (!fs.existsSync(target)) fs.copyFileSync(w.file, target);
      fs.unlinkSync(w.file);
      moved += 1;
    });
  } catch (err) {
    return { ok: false, code: 'move', file: monthFile, moved: moved };
  }

  return { ok: true, month: month, weeks: weeksWithStats.length, moved: moved, file: monthFile };
}

/** 归档目录里满一年的文件真删；空目录也收掉 */
function cleanupArchive(options) {
  const opts = options || {};
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const root = opts.root || store.planRoot();
  const base = path.join(root, '归档');
  const cutoff = now - KEEP_DAYS * 86400000;
  let removed = 0;

  function walk(dir) {
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch (err) {
      return;
    }
    names.forEach((name) => {
      const full = path.join(dir, name);
      let st = null;
      try {
        st = fs.statSync(full);
      } catch (err) {
        return;
      }
      if (st.isDirectory()) {
        walk(full);
        try {
          if (!fs.readdirSync(full).length) fs.rmdirSync(full);
        } catch (err) {
          /* 目录不空或没权限就算了 */
        }
        return;
      }
      if (st.mtimeMs < cutoff) {
        try {
          fs.unlinkSync(full);
          removed += 1;
        } catch (err) {
          /* 删不掉就下次再说 */
        }
      }
    });
  }

  walk(base);
  return { removed: removed };
}

module.exports = { maybeArchive, cleanupArchive, buildMonthReport, weeklyFiles };
