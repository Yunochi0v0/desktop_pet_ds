// =============================================================================
// Prompt Pet · 周报（本地模板版）
//
// 每周第一次打开时，给上一周写一份半页以内的周报：
//   · 只读数据，不调用模型：完成数、每天分布、写了几篇日记、一句结论；
//   · 只转述数字，不引用任何原话（PLAN_TODO_MEMORY §4.2）；
//   · 写完就不再重写；文件在 日记/<周>-周报.md。
//
// 为什么先不做「模型写的观察」：这一步是 P0 的验收项（7 天后自动出一段周总结），
// 模板已经能回答「这周到底做了多少」；等记忆线做完，再让模型在这份骨架上加一句观察。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const store = require('./plan-store');

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

function readDoneMap(root) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, '计划', '.done-at.json'), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

/** 上一周里写过日记的天数 */
function countJournalDays(root, start, end) {
  try {
    const dir = path.join(root, '日记');
    const names = fs.readdirSync(dir);
    let n = 0;
    names.forEach((name) => {
      const m = name.match(/^(\d{4})-(\d{2})-(\d{2})\.md$/);
      if (!m) return;
      const ts = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
      if (ts >= start && ts < end) n += 1;
    });
    return n;
  } catch (err) {
    return 0;
  }
}

/**
 * @param {{key:string, items:Array, doneMap:Object, start:number, journalDays:number}} input
 */
function buildWeekly(input) {
  const items = Array.isArray(input.items) ? input.items : [];
  const doneMap = input.doneMap || {};
  const start = input.start;
  const total = items.length;
  const done = items.filter((it) => it.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  const buckets = [0, 0, 0, 0, 0, 0, 0];
  let lastDay = -1;
  items.forEach((it) => {
    if (!it.done) return;
    const ts = Number(doneMap[it.id]) || Number(it.completedAt) || 0;
    if (!ts) return;
    const idx = Math.floor((ts - start) / 86400000);
    if (idx >= 0 && idx < 7) {
      buckets[idx] += 1;
      if (idx > lastDay) lastDay = idx;
    }
  });

  let conclusion = '这周没记任务。';
  if (total > 0) {
    if (done === 0) conclusion = '一条都没勾掉。下周把数量减半试试。';
    else if (pct >= 80) conclusion = '这周排得刚好，基本都做完了。';
    else if (pct >= 40) conclusion = '落了一半多，剩下的可以挪到下周。';
    else conclusion = '这周排得比能做的多，下周少排一点。';
    if (done > 0 && lastDay >= 0 && lastDay <= 2) conclusion += '后半周基本没动。';
  }

  const lines = [
    '# ' + input.key + ' 周报',
    '',
    '- 完成 ' + done + '/' + total + '（' + pct + '%）',
    '- 每天：' + buckets.map((n, i) => WEEKDAYS[i] + ' ' + n).join(' · '),
    '- 日记：写了 ' + (input.journalDays || 0) + ' 天',
    ...(input.mailDays ? ['- 邮件：有 ' + input.mailDays + ' 天的记录'] : []),
    '- ' + conclusion,
    '',
  ];
  return { text: lines.join('\n'), stats: { total: total, done: done, pct: pct, buckets: buckets } };
}

/** 数这 7 天里有几天的「记忆/邮件/YYYY-MM-DD.md」。 */
function countMailDays(root, start, end) {
  const dir = path.join(root, '记忆', '邮件');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    return 0;
  }
  let n = 0;
  for (const name of names) {
    const m = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(name);
    if (!m) continue;
    const ts = new Date(m[1] + 'T00:00:00').getTime();
    if (ts >= start && ts < end) n += 1;
  }
  return n;
}

/** 给上一周写周报；已经写过就跳过 */
function maybeWrite(options) {
  const opts = options || {};
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const root = opts.root || store.planRoot();
  const prevKey = store.isoWeekKey(new Date(now - 7 * 24 * 3600 * 1000));
  const prevStartDate = store.weekStart(prevKey);
  if (!prevStartDate) return { ok: false, code: 'bad-week' };
  const prevStart = prevStartDate.getTime();
  const key = prevKey;
  const outFile = path.join(root, '日记', key + '-周报.md');
  if (fs.existsSync(outFile)) return { ok: false, code: 'exists', file: outFile };

  const prevFile = path.join(root, '计划', key + '.md');
  const plan = store.readPlan(prevFile);
  if (plan.missing) return { ok: false, code: 'missing', file: prevFile };

  const built = buildWeekly({
    key: key,
    items: plan.items,
    doneMap: readDoneMap(root),
    start: prevStart,
    journalDays: countJournalDays(root, prevStart, prevStart + 7 * 86400000),
    mailDays: countMailDays(root, prevStart, prevStart + 7 * 86400000),
  });

  try {
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    const tmp = outFile + '.tmp';
    fs.writeFileSync(tmp, built.text, 'utf8');
    fs.renameSync(tmp, outFile);
  } catch (err) {
    return { ok: false, code: 'io', file: outFile };
  }
  return { ok: true, file: outFile, stats: built.stats };
}

module.exports = { buildWeekly, maybeWrite, countJournalDays };
